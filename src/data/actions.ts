// Casos de uso (escritas). Toda alteração do cadastro passa por aqui: valida a regra, grava com
// atualizar() e registra a atividade. Componentes não mexem no banco diretamente.

import { addDias, addMeses, agoraISO, dataBR, hoje, mesChave, mesLongo, type ISODate } from '../lib/dates';
import { moeda, type Centavos } from '../lib/format';
import { documentoValido, normalizarDocumento } from '../lib/br';
import { uid } from '../lib/util';
import { chavePix } from '../lib/pix';
import { apagarArquivo, apagarTodosArquivos, salvarArquivo } from './arquivos';
import { atualizar, bancoVazio, getDb, substituirBanco } from './store';
import { contratoAtivo, fimDoPrazo, imovel, mesclarEncargos, mesDaMudanca, parcelaDoMes, pessoa, primeiroVencimentoPadrao, repasseDaParcela } from './selectors';
import type {
  Atividade,
  CategoriaDocumento,
  Contrato,
  Database,
  Documento,
  Empresa,
  Id,
  Imovel,
  Mes,
  Pagamento,
  Papel,
  Pessoa,
  Reajuste,
} from './types';

function registrar(db: Database, texto: string, tipo: Atividade['tipo'], link?: string): Database {
  const a: Atividade = { id: uid('at'), quando: agoraISO(), texto, tipo, link };
  return { ...db, atividades: [a, ...db.atividades].slice(0, 400) };
}

const limparTexto = (s?: string) => {
  const t = s?.trim();
  return t ? t : undefined;
};

// ---------------- escritório ----------------

export function salvarEmpresa(dados: Partial<Empresa>): void {
  if (dados.nome != null && !dados.nome.trim()) throw new Error('Informe o nome da imobiliária (ou o seu, se trabalha sozinho).');
  // a tela manda o CNPJ/CPF como digitado (com pontos): guarda normalizado, igual ao das pessoas
  if ('documento' in dados) {
    const documento = dados.documento ? normalizarDocumento(dados.documento) : undefined;
    if (documento && !documentoValido(documento)) throw new Error('CNPJ ou CPF do escritório com dígito verificador errado. Confira os números.');
    dados = { ...dados, documento };
  }
  if (dados.pixChave?.trim() && !chavePix(dados.pixChave))
    throw new Error('Chave PIX não reconhecida. Use CPF, CNPJ, e-mail, celular com DDD ou a chave aleatória do banco.');
  atualizar((db) => registrar({ ...db, configurado: true, empresa: { ...db.empresa, ...dados } }, 'Dados do escritório atualizados', 'sistema', '/ajustes'));
}

// ---------------- pessoas ----------------

export type PessoaEntrada = Omit<Pessoa, 'id' | 'criadoEm' | 'atualizadoEm'> & { id?: Id };

export function salvarPessoa(entrada: PessoaEntrada): Pessoa {
  const nome = entrada.nome.trim();
  if (!nome) throw new Error('Informe o nome.');
  if (!entrada.papeis.length) throw new Error('Marque se é proprietário, inquilino ou fiador.');
  if (entrada.taxaAdministracao != null && (entrada.taxaAdministracao < 0 || entrada.taxaAdministracao > 10000)) throw new Error('Taxa de administração entre 0% e 100%.');
  const documento = entrada.documento ? normalizarDocumento(entrada.documento) : undefined;
  if (documento && !documentoValido(documento)) throw new Error('CPF ou CNPJ com dígito verificador errado. Confira os números.');
  const db = getDb();
  if (documento) {
    const outro = db.pessoas.find((p) => p.documento === documento && p.id !== entrada.id);
    if (outro) throw new Error(`Esse CPF/CNPJ já está cadastrado para ${outro.nome}. Abra o cadastro dele e marque o papel que falta.`);
  }
  const codigo = limparTexto(entrada.codigo);
  if (codigo) {
    const outro = db.pessoas.find((p) => p.codigo?.toUpperCase() === codigo.toUpperCase() && p.id !== entrada.id);
    if (outro) throw new Error(`O código ${codigo} já é de ${outro.nome}.`);
  }
  const existente = entrada.id ? db.pessoas.find((p) => p.id === entrada.id) : undefined;
  const p: Pessoa = {
    ...entrada,
    id: existente?.id ?? uid('p'),
    codigo,
    nome,
    documento,
    criadoEm: existente?.criadoEm ?? agoraISO(),
    atualizadoEm: existente ? agoraISO() : undefined,
  };
  atualizar((d) =>
    registrar(
      { ...d, pessoas: existente ? d.pessoas.map((x) => (x.id === p.id ? p : x)) : [...d.pessoas, p] },
      `${existente ? 'Cadastro atualizado' : 'Cadastrado'}: ${p.nome}`,
      'cadastro',
      `/pessoas/${p.id}`,
    ),
  );
  return p;
}

export function excluirPessoa(id: Id): void {
  const db = getDb();
  const p = pessoa(db, id);
  if (!p) return;
  if (db.contratos.some((c) => c.inquilinoId === id || c.fiadorIds.includes(id)))
    throw new Error(`${p.nome} aparece em contrato. Contratos são histórico financeiro e não podem perder a pessoa.`);
  if (db.imoveis.some((i) => i.proprietarioId === id)) throw new Error(`${p.nome} é dono de imóvel cadastrado. Troque o proprietário do imóvel antes.`);
  const docs = db.documentos.filter((d) => d.pessoaId === id);
  for (const d of docs) apagarArquivo(d.id).catch(() => undefined);
  atualizar((d) =>
    registrar(
      { ...d, pessoas: d.pessoas.filter((x) => x.id !== id), documentos: d.documentos.filter((x) => x.pessoaId !== id) },
      `Cadastro excluído: ${p.nome}`,
      'cadastro',
    ),
  );
}

export function adicionarPapel(id: Id, papel: Papel): void {
  atualizar((d) => ({ ...d, pessoas: d.pessoas.map((p) => (p.id === id && !p.papeis.includes(papel) ? { ...p, papeis: [...p.papeis, papel] } : p)) }));
}

// ---------------- imóveis ----------------

export type ImovelEntrada = Omit<Imovel, 'id' | 'criadoEm' | 'atualizadoEm' | 'fotos'> & { id?: Id };

export function salvarImovel(entrada: ImovelEntrada): Imovel {
  const apelido = entrada.apelido.trim();
  if (!apelido) throw new Error('Dê um nome curto ao imóvel (ex.: "Casa da Rua das Acácias", "Sala 302").');
  if (!entrada.endereco.logradouro?.trim()) throw new Error('Informe o endereço do imóvel.');
  const db = getDb();
  if (entrada.proprietarioId && !pessoa(db, entrada.proprietarioId)) throw new Error('Proprietário não encontrado.');
  const codigo = limparTexto(entrada.codigo);
  if (codigo) {
    const outro = db.imoveis.find((i) => i.codigo?.toUpperCase() === codigo.toUpperCase() && i.id !== entrada.id);
    if (outro) throw new Error(`O código ${codigo} já é de ${outro.apelido}.`);
  }
  const existente = entrada.id ? db.imoveis.find((i) => i.id === entrada.id) : undefined;
  const im: Imovel = {
    ...entrada,
    id: existente?.id ?? uid('i'),
    codigo,
    apelido,
    fotos: existente?.fotos ?? [],
    criadoEm: existente?.criadoEm ?? agoraISO(),
    atualizadoEm: existente ? agoraISO() : undefined,
  };
  atualizar((d) =>
    registrar(
      { ...d, imoveis: existente ? d.imoveis.map((x) => (x.id === im.id ? im : x)) : [...d.imoveis, im] },
      `${existente ? 'Imóvel atualizado' : 'Imóvel cadastrado'}: ${im.apelido}`,
      'cadastro',
      `/imoveis/${im.id}`,
    ),
  );
  return im;
}

export function excluirImovel(id: Id): void {
  const db = getDb();
  const im = imovel(db, id);
  if (!im) return;
  if (db.contratos.some((c) => c.imovelId === id)) throw new Error('Este imóvel tem contrato registrado e faz parte do histórico. Marque como indisponível em vez de excluir.');
  for (const d of db.documentos.filter((x) => x.imovelId === id)) apagarArquivo(d.id).catch(() => undefined);
  atualizar((d) =>
    registrar(
      { ...d, imoveis: d.imoveis.filter((x) => x.id !== id), documentos: d.documentos.filter((x) => x.imovelId !== id) },
      `Imóvel excluído: ${im.apelido}`,
      'cadastro',
    ),
  );
}

// ---------------- contratos ----------------

export type ContratoEntrada = Omit<Contrato, 'id' | 'criadoEm' | 'atualizadoEm' | 'reajustes' | 'fim' | 'primeiroVencimento'> & {
  id?: Id;
  fim?: ISODate;
  primeiroVencimento?: ISODate;
};

export function validarContrato(db: Database, e: ContratoEntrada): void {
  if (!imovel(db, e.imovelId)) throw new Error('Escolha o imóvel.');
  if (!pessoa(db, e.inquilinoId)) throw new Error('Escolha o inquilino.');
  if (e.fiadorIds.includes(e.inquilinoId)) throw new Error('O inquilino não pode ser fiador dele mesmo.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.inicio)) throw new Error('Informe a data de início.');
  if (!(e.prazoMeses > 0 && e.prazoMeses <= 600)) throw new Error('Prazo em meses deve ficar entre 1 e 600.');
  if (!(e.aluguel > 0)) throw new Error('Informe o valor do aluguel.');
  if (!(e.diaVencimento >= 1 && e.diaVencimento <= 31)) throw new Error('Dia do vencimento entre 1 e 31.');
  if (e.multaAtraso < 0 || e.multaAtraso > 10000) throw new Error('Multa por atraso entre 0% e 100%.');
  if (e.jurosMes < 0 || e.jurosMes > 1000) throw new Error('Juros ao mês entre 0% e 10%.');
  if (e.taxaAdministracao != null && (e.taxaAdministracao < 0 || e.taxaAdministracao > 10000)) throw new Error('Taxa de administração entre 0% e 100%.');
  if (e.fim && e.fim < e.inicio) throw new Error('O término não pode ser antes do início.');
  if (e.garantia === 'fiador' && e.fiadorIds.length === 0) throw new Error('Garantia por fiador: escolha o fiador (ou troque a garantia).');
  if (e.emDiaAte && !/^\d{4}-\d{2}$/.test(e.emDiaAte)) throw new Error('Mês dos aluguéis já acertados inválido.');
  if (e.emDiaAte && e.emDiaAte > mesChave(hoje())) throw new Error('Os aluguéis acertados antes do sistema vão no máximo até o mês atual.');
  // um imóvel não pode ter dois contratos ativos ao mesmo tempo
  const fimNovo = e.encerradoEm ?? '9999-12-31';
  const conflito = db.contratos.find(
    (c) => c.id !== e.id && c.imovelId === e.imovelId && c.inicio < fimNovo && (c.encerradoEm ?? '9999-12-31') > e.inicio,
  );
  if (conflito) {
    const inq = pessoa(db, conflito.inquilinoId);
    throw new Error(`Este imóvel já tem contrato ativo nesse período (${inq?.nome ?? 'outro inquilino'}). Encerre o anterior primeiro.`);
  }
}

export function salvarContrato(entrada: ContratoEntrada): Contrato {
  const db = getDb();
  validarContrato(db, entrada);
  const codigo = limparTexto(entrada.codigo);
  if (codigo) {
    const outro = db.contratos.find((c) => c.codigo?.toUpperCase() === codigo.toUpperCase() && c.id !== entrada.id);
    if (outro) throw new Error(`O código ${codigo} já é de outro contrato.`);
  }
  const existente = entrada.id ? db.contratos.find((c) => c.id === entrada.id) : undefined;
  const primeiroVencimento = entrada.primeiroVencimento || primeiroVencimentoPadrao(entrada.inicio, entrada.diaVencimento);
  const pagos = existente ? db.pagamentos.filter((p) => p.contratoId === existente.id) : [];
  // mudar o início não pode esconder aluguel já pago (ele ficaria antes do 1º vencimento)
  const antesDoInicio = pagos.filter((p) => p.ref < mesChave(primeiroVencimento)).sort((a, b) => a.ref.localeCompare(b.ref))[0];
  if (antesDoInicio)
    throw new Error(`Há pagamento do aluguel de ${mesLongo(antesDoInicio.ref)}, antes do 1º vencimento novo (${dataBR(primeiroVencimento)}). Confira o início e o 1º vencimento, ou exclua o pagamento antes.`);
  // com aluguel já pago, condomínio e IPTU novos valem deste mês em diante (os meses pagos ficam como eram)
  const encargos = existente && pagos.length ? mesclarEncargos(existente.encargos, entrada.encargos, mesDaMudanca(pagos, mesChave(hoje()))) : entrada.encargos;
  const c: Contrato = {
    ...entrada,
    encargos,
    id: existente?.id ?? uid('c'),
    codigo,
    fim: entrada.fim || fimDoPrazo(entrada.inicio, entrada.prazoMeses),
    primeiroVencimento,
    reajustes: existente?.reajustes ?? [],
    criadoEm: existente?.criadoEm ?? agoraISO(),
    atualizadoEm: existente ? agoraISO() : undefined,
  };
  const inq = pessoa(db, c.inquilinoId);
  atualizar((d) => {
    let novo = { ...d, contratos: existente ? d.contratos.map((x) => (x.id === c.id ? c : x)) : [...d.contratos, c] };
    // quem entra num contrato ganha o papel correspondente
    novo = {
      ...novo,
      pessoas: novo.pessoas.map((p) => {
        if (p.id === c.inquilinoId && !p.papeis.includes('inquilino')) return { ...p, papeis: [...p.papeis, 'inquilino' as Papel] };
        if (c.fiadorIds.includes(p.id) && !p.papeis.includes('fiador')) return { ...p, papeis: [...p.papeis, 'fiador' as Papel] };
        return p;
      }),
    };
    return registrar(novo, `${existente ? 'Contrato alterado' : 'Contrato novo'}: ${inq?.nome ?? ''}`, 'contrato', `/contratos/${c.id}`);
  });
  return c;
}

export function encerrarContrato(id: Id, data: ISODate, motivo?: string): void {
  const db = getDb();
  const c = db.contratos.find((x) => x.id === id);
  if (!c) throw new Error('Contrato não encontrado.');
  if (data < c.inicio) throw new Error('A data de saída não pode ser antes do início do contrato.');
  atualizar((d) =>
    registrar(
      { ...d, contratos: d.contratos.map((x) => (x.id === id ? { ...x, encerradoEm: data, motivoEncerramento: limparTexto(motivo), atualizadoEm: agoraISO() } : x)) },
      `Contrato encerrado em ${dataBR(data)}: ${pessoa(d, c.inquilinoId)?.nome ?? ''}`,
      'contrato',
      `/contratos/${id}`,
    ),
  );
}

export function desfazerEncerramento(id: Id): void {
  const db = getDb();
  const c = db.contratos.find((x) => x.id === id);
  if (!c) return;
  const sem = { ...c, encerradoEm: undefined, motivoEncerramento: undefined };
  validarContrato(db, sem);
  atualizar((d) => registrar({ ...d, contratos: d.contratos.map((x) => (x.id === id ? sem : x)) }, 'Encerramento desfeito', 'contrato', `/contratos/${id}`));
}

/** Prorroga o prazo (aditivo de renovação). */
export function renovarContrato(id: Id, meses: number): void {
  if (!(meses > 0 && meses <= 120)) throw new Error('Renove por 1 a 120 meses.');
  const c = getDb().contratos.find((x) => x.id === id);
  if (!c) throw new Error('Contrato não encontrado.');
  if (c.encerradoEm) throw new Error('Contrato encerrado não se renova. Desfaça o encerramento antes, ou faça um contrato novo.');
  const prazoMeses = c.prazoMeses + meses;
  // término combinado diferente do calculado: renova a partir dele
  const fim = c.fim === fimDoPrazo(c.inicio, c.prazoMeses) ? fimDoPrazo(c.inicio, prazoMeses) : addDias(addMeses(addDias(c.fim, 1), meses), -1);
  atualizar((d) =>
    registrar(
      { ...d, contratos: d.contratos.map((x) => (x.id === id ? { ...x, prazoMeses, fim, atualizadoEm: agoraISO() } : x)) },
      `Contrato renovado por ${meses} meses (até ${dataBR(fim)})`,
      'contrato',
      `/contratos/${id}`,
    ),
  );
}

export function excluirContrato(id: Id): void {
  const db = getDb();
  if (db.pagamentos.some((p) => p.contratoId === id)) throw new Error('Este contrato tem pagamentos registrados. Encerre em vez de excluir (é histórico financeiro).');
  for (const d of db.documentos.filter((x) => x.contratoId === id)) apagarArquivo(d.id).catch(() => undefined);
  atualizar((d) =>
    registrar(
      {
        ...d,
        contratos: d.contratos.filter((x) => x.id !== id),
        lancamentos: d.lancamentos.filter((x) => x.contratoId !== id),
        repasses: d.repasses.filter((x) => x.contratoId !== id),
        documentos: d.documentos.filter((x) => x.contratoId !== id),
      },
      'Contrato excluído (cadastrado por engano)',
      'contrato',
    ),
  );
}

// ---------------- reajuste ----------------

export function registrarReajuste(contratoId: Id, r: Omit<Reajuste, 'id' | 'registradoEm'>): void {
  if (!(r.valorNovo > 0)) throw new Error('Informe o valor novo do aluguel.');
  if (!/^\d{4}-\d{2}$/.test(r.aPartirDe)) throw new Error('Informe o mês a partir do qual vale o valor novo.');
  const c = getDb().contratos.find((x) => x.id === contratoId);
  if (!c) throw new Error('Contrato não encontrado.');
  const novo: Reajuste = { ...r, id: uid('r'), registradoEm: agoraISO() };
  atualizar((d) =>
    registrar(
      {
        ...d,
        contratos: d.contratos.map((x) =>
          x.id === contratoId ? { ...x, reajustes: [...x.reajustes.filter((y) => y.aPartirDe !== r.aPartirDe), novo].sort((a, b) => a.aPartirDe.localeCompare(b.aPartirDe)) } : x,
        ),
      },
      `Reajuste: ${moeda(r.valorAnterior)} para ${moeda(r.valorNovo)} a partir de ${mesLongo(r.aPartirDe)}`,
      'contrato',
      `/contratos/${contratoId}`,
    ),
  );
}

export function excluirReajuste(contratoId: Id, reajusteId: Id): void {
  atualizar((d) =>
    registrar(
      { ...d, contratos: d.contratos.map((x) => (x.id === contratoId ? { ...x, reajustes: x.reajustes.filter((r) => r.id !== reajusteId) } : x)) },
      'Reajuste removido',
      'contrato',
      `/contratos/${contratoId}`,
    ),
  );
}

// ---------------- pagamentos ----------------

export type PagamentoEntrada = Omit<Pagamento, 'id' | 'criadoEm'>;

export function registrarPagamento(e: PagamentoEntrada): Pagamento {
  const db = getDb();
  const c = db.contratos.find((x) => x.id === e.contratoId);
  if (!c) throw new Error('Contrato não encontrado.');
  if (!(e.valor > 0)) throw new Error('Informe o valor recebido.');
  if (e.multa < 0 || e.juros < 0 || e.desconto < 0) throw new Error('Multa, juros e desconto não podem ser negativos.');
  if (e.multa + e.juros > e.valor) throw new Error('Multa e juros não podem passar do valor recebido.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.data)) throw new Error('Informe a data do pagamento.');
  if (e.data > hoje()) throw new Error('A data do pagamento não pode ser no futuro.');
  const p: Pagamento = { ...e, obs: limparTexto(e.obs), id: uid('pg'), criadoEm: agoraISO() };
  const inq = pessoa(db, c.inquilinoId);
  atualizar((d) =>
    registrar(
      { ...d, pagamentos: [...d.pagamentos, p] },
      `${inq?.nome ?? 'Inquilino'} pagou ${moeda(p.valor)} (aluguel de ${mesLongo(p.ref)})`,
      'pagamento',
      `/contratos/${c.id}`,
    ),
  );
  return p;
}

export function excluirPagamento(id: Id): Pagamento | undefined {
  const p = getDb().pagamentos.find((x) => x.id === id);
  if (!p) return undefined;
  atualizar((d) =>
    registrar({ ...d, pagamentos: d.pagamentos.filter((x) => x.id !== id) }, `Pagamento de ${moeda(p.valor)} desfeito (${mesLongo(p.ref)})`, 'pagamento', `/contratos/${p.contratoId}`),
  );
  return p;
}

/** Volta um pagamento desfeito (botão "Desfazer" do aviso). */
export function restaurarPagamento(p: Pagamento): void {
  atualizar((d) => ({ ...d, pagamentos: [...d.pagamentos.filter((x) => x.id !== p.id), p] }));
}

// ---------------- cobranças avulsas ----------------

export function lancarAvulso(contratoId: Id, ref: Mes, descricao: string, valor: Centavos): void {
  if (!descricao.trim()) throw new Error('Descreva a cobrança (ex.: "IPTU parcela 3", "Conserto do chuveiro").');
  if (!valor) throw new Error('Informe o valor.');
  if (!getDb().contratos.some((c) => c.id === contratoId)) throw new Error('Contrato não encontrado.');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ref)) throw new Error('Mês inválido.');
  atualizar((d) =>
    registrar(
      { ...d, lancamentos: [...d.lancamentos, { id: uid('l'), contratoId, ref, descricao: descricao.trim(), valor, criadoEm: agoraISO() }] },
      `${valor > 0 ? 'Cobrança' : 'Desconto'} de ${moeda(Math.abs(valor))} em ${mesLongo(ref)}: ${descricao.trim()}`,
      'pagamento',
      `/contratos/${contratoId}`,
    ),
  );
}

export function excluirAvulso(id: Id): void {
  atualizar((d) => ({ ...d, lancamentos: d.lancamentos.filter((x) => x.id !== id) }));
}

// ---------------- repasses ----------------

export function registrarRepasses(lista: { contratoId: Id; ref: Mes; valor: Centavos }[], data: ISODate, obs?: string): void {
  if (!lista.length) throw new Error('Nada selecionado para repassar.');
  if (lista.some((r) => !(r.valor > 0))) throw new Error('Valor de repasse inválido.');
  const total = lista.reduce((s, r) => s + r.valor, 0);
  const criadoEm = agoraISO();
  // guarda a taxa da época em cada repasse (a do mês, se ele já teve repasse antes)
  const taxa = (d: Database, r: { contratoId: Id; ref: Mes }) => {
    const c = d.contratos.find((x) => x.id === r.contratoId);
    const parcela = c && parcelaDoMes(d, c, r.ref, hoje());
    return c && parcela ? repasseDaParcela(d, c, parcela).taxaPct : undefined;
  };
  atualizar((d) =>
    registrar(
      { ...d, repasses: [...d.repasses, ...lista.map((r) => ({ ...r, id: uid('rp'), data, taxaPct: taxa(d, r), obs: limparTexto(obs), criadoEm }))] },
      `Repasse de ${moeda(total)} registrado (${lista.length === 1 ? '1 aluguel' : `${lista.length} aluguéis`})`,
      'repasse',
      '/repasses',
    ),
  );
}

export function excluirRepasse(id: Id): void {
  atualizar((d) => registrar({ ...d, repasses: d.repasses.filter((x) => x.id !== id) }, 'Repasse desfeito', 'repasse', '/repasses'));
}

// ---------------- documentos e fotos ----------------

export async function adicionarDocumento(
  arquivo: Blob,
  meta: { nome: string; categoria: CategoriaDocumento; pessoaId?: Id; contratoId?: Id; imovelId?: Id; validade?: ISODate; obs?: string },
): Promise<Documento> {
  const doc: Documento = {
    id: uid('d'),
    nome: meta.nome.trim() || 'Documento',
    categoria: meta.categoria,
    mime: arquivo.type || 'application/octet-stream',
    tamanho: arquivo.size,
    pessoaId: meta.pessoaId,
    contratoId: meta.contratoId,
    imovelId: meta.imovelId,
    validade: meta.validade,
    obs: limparTexto(meta.obs),
    criadoEm: agoraISO(),
  };
  await salvarArquivo(doc.id, arquivo);
  atualizar((d) => {
    let novo = { ...d, documentos: [...d.documentos, doc] };
    if (doc.categoria === 'foto' && doc.imovelId) {
      novo = { ...novo, imoveis: novo.imoveis.map((i) => (i.id === doc.imovelId ? { ...i, fotos: [...i.fotos, doc.id] } : i)) };
    }
    const onde = doc.contratoId ? `/contratos/${doc.contratoId}` : doc.pessoaId ? `/pessoas/${doc.pessoaId}` : doc.imovelId ? `/imoveis/${doc.imovelId}` : undefined;
    return doc.categoria === 'foto' ? novo : registrar(novo, `Documento guardado: ${doc.nome}`, 'documento', onde);
  });
  return doc;
}

export async function excluirDocumento(id: Id): Promise<void> {
  await apagarArquivo(id).catch(() => undefined);
  atualizar((d) => ({
    ...d,
    documentos: d.documentos.filter((x) => x.id !== id),
    imoveis: d.imoveis.map((i) => (i.fotos.includes(id) ? { ...i, fotos: i.fotos.filter((f) => f !== id) } : i)),
  }));
}

export function renomearDocumento(id: Id, nome: string, categoria: CategoriaDocumento): void {
  if (!nome.trim()) throw new Error('Dê um nome ao documento.');
  atualizar((d) => ({ ...d, documentos: d.documentos.map((x) => (x.id === id ? { ...x, nome: nome.trim(), categoria } : x)) }));
}

export function definirCapa(imovelId: Id, fotoId: Id): void {
  atualizar((d) => ({ ...d, imoveis: d.imoveis.map((i) => (i.id === imovelId ? { ...i, fotos: [fotoId, ...i.fotos.filter((f) => f !== fotoId)] } : i)) }));
}

// ---------------- base inteira ----------------

/** Apaga tudo (cadastro e arquivos) e volta para a tela de boas-vindas. */
export async function apagarTudo(manterEscritorio = false): Promise<void> {
  const empresa = getDb().empresa;
  await apagarTodosArquivos().catch(() => undefined);
  const vazio = bancoVazio();
  substituirBanco(manterEscritorio ? { ...vazio, configurado: true, empresa } : vazio);
}

export function terminouBoasVindas(): void {
  atualizar((d) => ({ ...d, configurado: true }));
}

export const contratosAtivosDoInquilino = (db: Database, pessoaId: Id) =>
  db.contratos.filter((c) => c.inquilinoId === pessoaId && contratoAtivo(c, hoje()));

export const mesAtual = (): Mes => mesChave(hoje());

/** Grava o resultado de uma importação de planilha (já conferido na tela). */
export function aplicarImportacao(novo: Database, texto: string): void {
  substituirBanco(registrar({ ...novo, configurado: true, exemplo: false }, texto, 'sistema', '/planilha'));
}

/** Volta o cadastro a um estado anterior (desfazer importação, restaurar cópia). */
export function restaurarBanco(db: Database, texto?: string): void {
  substituirBanco(texto ? registrar(db, texto, 'sistema') : db);
}

/** Troca tudo pelos dados de exemplo (mantém o nome e a logo do escritório). */
export async function carregarExemplo(): Promise<void> {
  const empresa = getDb().empresa;
  await apagarTodosArquivos().catch(() => undefined);
  const { bancoDeExemplo } = await import('./exemplo');
  substituirBanco(bancoDeExemplo(hoje(), empresa));
}
