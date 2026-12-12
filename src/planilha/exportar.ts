// Exporta o cadastro para uma planilha no MESMO formato do modelo: dá para editar no Excel e
// importar de volta (casa pelos códigos, então atualiza em vez de duplicar).

import { mesChave, type ISODate } from '../lib/dates';
import { mascaraDocumento } from '../lib/br';
import type { AbaParaGravar, FormatoColuna } from '../lib/xlsx';
import { aluguelVigente, codigoSugerido, encargosDoMes, parcelaDoMes, repasseDaParcela } from '../data/selectors';
import type { Contrato, Database, Id, Imovel, Pagamento, Papel, Pessoa } from '../data/types';
import { MODELO, type ChaveAba, type ColunaModelo } from './modelo';

/** O sistema aceita texto livre ("Em reforma (telhado)"); a planilha só aceita os itens da lista. */
function situacaoParaLista(indisponivel?: string): string {
  if (!indisponivel) return 'Disponível';
  const lista = MODELO.listas.situacaoImovel ?? [];
  const exato = lista.find((o) => indisponivel.toLowerCase().startsWith(o.toLowerCase()) && o !== 'Disponível');
  if (exato) return exato;
  return /propriet|dono/i.test(indisponivel) ? 'Uso do proprietário' : 'Em reforma';
}

const PREFIXO: Record<Papel, string> = { proprietario: 'PRO', inquilino: 'INQ', fiador: 'FIA' };

/** Dá código a quem ainda não tem (cadastros feitos na tela). Puro: devolve o banco novo, ou o mesmo se nada mudou. */
export function comCodigos(db: Database): Database {
  let mudou = false;
  const pessoas = [...db.pessoas];
  pessoas.forEach((p, i) => {
    if (p.codigo) return;
    const prefixo = PREFIXO[p.papeis[0] ?? 'inquilino'];
    pessoas[i] = { ...p, codigo: codigoSugerido(pessoas, prefixo) };
    mudou = true;
  });
  const imoveis = [...db.imoveis];
  imoveis.forEach((im, i) => {
    if (im.codigo) return;
    imoveis[i] = { ...im, codigo: codigoSugerido(imoveis, 'IMO') };
    mudou = true;
  });
  const contratos = [...db.contratos].sort((a, b) => a.inicio.localeCompare(b.inicio));
  contratos.forEach((c, i) => {
    if (c.codigo) return;
    contratos[i] = { ...c, codigo: codigoSugerido(contratos, 'CON') };
    mudou = true;
  });
  return mudou ? { ...db, pessoas, imoveis, contratos } : db;
}

const FORMATO: Partial<Record<ColunaModelo['tipo'], FormatoColuna>> = {
  data: 'data',
  dinheiro: 'dinheiro',
  pct: 'pct',
  inteiro: 'numero',
  numero: 'numero',
  codigo: 'texto',
  documento: 'texto',
  telefone: 'texto',
  cep: 'texto',
  mes: 'texto',
};

type Valor = string | number | null | undefined;

const reais = (c?: number) => (c == null ? undefined : c / 100);
const pct = (p?: number) => (p == null ? undefined : p / 100);
const mesBR = (m?: string) => (m ? `${m.slice(5, 7)}/${m.slice(0, 4)}` : undefined);
const doc = (d?: string) => (d ? mascaraDocumento(d) : undefined);

const LISTA_GARANTIA: Record<Contrato['garantia'], string> = {
  fiador: 'Fiador',
  caucao: 'Caução',
  'seguro-fianca': 'Seguro fiança',
  titulo: 'Título de capitalização',
  'fianca-bancaria': 'Fiança bancária',
  nenhuma: 'Sem garantia',
};

const capitalizar = (s?: string) => (s ? s[0].toUpperCase() + s.slice(1) : undefined);

function valoresPessoa(p: Pessoa): Record<string, Valor> {
  return {
    codigo: p.codigo,
    nome: p.nome,
    tipo: p.tipo === 'PJ' ? 'Jurídica' : 'Física',
    documento: doc(p.documento),
    rg: p.rg,
    orgaoEmissor: p.orgaoEmissor,
    nascimento: p.nascimento,
    estadoCivil: p.estadoCivil,
    profissao: p.profissao,
    nacionalidade: p.nacionalidade,
    representante: p.representante,
    telefone: p.telefone,
    whatsapp: p.whatsapp,
    email: p.email,
    empregador: p.empregador,
    renda: reais(p.renda),
    conjugeNome: p.conjugeNome,
    conjugeCpf: doc(p.conjugeCpf),
    emergenciaNome: p.emergenciaNome,
    emergenciaTelefone: p.emergenciaTelefone,
    imovelGarantia: p.imovelGarantia,
    cep: p.endereco?.cep,
    logradouro: p.endereco?.logradouro,
    numero: p.endereco?.numero,
    complemento: p.endereco?.complemento,
    bairro: p.endereco?.bairro,
    cidade: p.endereco?.cidade,
    uf: p.endereco?.uf,
    banco: p.banco?.banco,
    agencia: p.banco?.agencia,
    conta: p.banco?.conta,
    tipoConta: p.banco?.tipoConta,
    pix: p.banco?.pix,
    taxaAdministracao: pct(p.taxaAdministracao),
    obs: p.obs,
  };
}

function valoresImovel(db: Database, im: Imovel): Record<string, Valor> {
  const dono = db.pessoas.find((p) => p.id === im.proprietarioId);
  return {
    codigo: im.codigo,
    proprietario: dono?.codigo,
    proprietarioNome: dono?.nome,
    apelido: im.apelido,
    tipo: im.tipo,
    finalidade: capitalizar(im.finalidade),
    cep: im.endereco.cep,
    logradouro: im.endereco.logradouro,
    numero: im.endereco.numero,
    complemento: im.endereco.complemento,
    bairro: im.endereco.bairro,
    cidade: im.endereco.cidade,
    uf: im.endereco.uf,
    areaM2: im.areaM2,
    quartos: im.quartos,
    banheiros: im.banheiros,
    vagas: im.vagas,
    matricula: im.matricula,
    inscricaoIptu: im.inscricaoIptu,
    codigoAgua: im.codigoAgua,
    codigoLuz: im.codigoLuz,
    aluguelPedido: reais(im.aluguelPedido),
    condominio: reais(im.condominio),
    iptuAnual: reais(im.iptuAnual),
    situacao: situacaoParaLista(im.indisponivel),
    descricao: im.descricao,
    obs: im.obs,
  };
}

function valoresContrato(db: Database, c: Contrato, hoje: ISODate): Record<string, Valor> {
  const im = db.imoveis.find((i) => i.id === c.imovelId);
  const inq = db.pessoas.find((p) => p.id === c.inquilinoId);
  const fiadores = c.fiadorIds.map((id) => db.pessoas.find((p) => p.id === id)?.codigo).filter(Boolean);
  const atual = aluguelVigente(c, mesChave(hoje));
  // o último reajuste que já vale (um futuro, já registrado, mudaria o valor de hoje na volta)
  const ultimo = c.reajustes.filter((r) => r.aPartirDe <= mesChave(hoje)).at(-1)?.aPartirDe ?? c.reajusteBase;
  const encargo = (nome: string) => encargosDoMes(c, mesChave(hoje)).find((e) => e.descricao.toLowerCase().startsWith(nome))?.valor;
  return {
    codigo: c.codigo,
    imovel: im?.codigo,
    imovelNome: im?.apelido,
    inquilino: inq?.codigo,
    inquilinoNome: inq?.nome,
    fiador: fiadores.join(', '),
    finalidade: capitalizar(c.finalidade),
    inicio: c.inicio,
    prazoMeses: c.prazoMeses,
    fim: c.fim,
    aluguelAtual: reais(atual),
    aluguelInicial: atual !== c.aluguel ? reais(c.aluguel) : undefined,
    ultimoReajuste: mesBR(ultimo),
    // sem o campo, escreve "Nenhum": vazio na volta seria lido como "pago até o mês passado"
    emDiaAte: c.emDiaAte ? mesBR(c.emDiaAte) : mesChave(c.primeiroVencimento) < mesChave(hoje) ? 'Nenhum' : undefined,
    diaVencimento: c.diaVencimento,
    primeiroVencimento: c.primeiroVencimento,
    indice: c.indice,
    garantia: LISTA_GARANTIA[c.garantia],
    garantiaValor: reais(c.garantiaValor),
    garantiaDetalhe: c.garantiaDetalhe,
    garantiaVence: c.garantiaVence,
    seguroIncendioVence: c.seguroIncendioVence,
    multaAtraso: pct(c.multaAtraso),
    jurosMes: pct(c.jurosMes),
    multaRescisoria: c.multaRescisoria,
    taxaAdministracao: pct(c.taxaAdministracao),
    condominio: reais(encargo('condom')),
    iptu: reais(encargo('iptu')),
    situacao: c.encerradoEm ? 'Encerrado' : 'Ativo',
    encerradoEm: c.encerradoEm,
    obs: c.obs,
  };
}

/**
 * Quais pagamentos já foram repassados ao dono: com o mês todo repassado, todos; com repasse parcial,
 * os mais antigos cuja parte líquida cabe no que foi repassado (a importação refaz o repasse assim).
 */
function pagamentosRepassados(db: Database, hoje: ISODate): Set<Id> {
  const sim = new Set<Id>();
  for (const c of db.contratos) {
    for (const ref of new Set(db.pagamentos.filter((p) => p.contratoId === c.id).map((p) => p.ref))) {
      const parcela = parcelaDoMes(db, c, ref, hoje);
      if (!parcela || parcela.recebido <= 0) continue;
      const rp = repasseDaParcela(db, c, parcela);
      let acumulado = 0;
      for (const p of [...parcela.pagamentos].sort((a, b) => a.data.localeCompare(b.data) || a.criadoEm.localeCompare(b.criadoEm))) {
        acumulado += Math.round((rp.aRepassar * p.valor) / parcela.recebido);
        if (rp.pendente === 0 || acumulado <= rp.repassado + 1) sim.add(p.id);
      }
    }
  }
  return sim;
}

function valoresPagamento(db: Database, p: Pagamento, repassados: Set<Id>): Record<string, Valor> {
  const c = db.contratos.find((x) => x.id === p.contratoId);
  const repassado = repassados.has(p.id);
  const inq = db.pessoas.find((x) => x.id === c?.inquilinoId);
  return {
    contrato: c?.codigo,
    contratoNome: inq?.nome,
    mes: mesBR(p.ref),
    data: p.data,
    valor: reais(p.valor),
    multaJuros: reais(p.multa + p.juros) || undefined,
    desconto: reais(p.desconto) || undefined,
    forma: MODELO.listas.forma.includes(p.forma) ? p.forma : undefined,
    repassado: repassado ? 'Sim' : 'Não',
    obs: p.obs,
  };
}

export function abasParaExportar(db: Database, hoje: ISODate): AbaParaGravar[] {
  const repassados = pagamentosRepassados(db, hoje);
  const linhasPorAba: Record<ChaveAba, Record<string, Valor>[]> = {
    proprietarios: db.pessoas.filter((p) => p.papeis.includes('proprietario')).map(valoresPessoa),
    imoveis: db.imoveis.map((i) => valoresImovel(db, i)),
    inquilinos: db.pessoas.filter((p) => p.papeis.includes('inquilino')).map(valoresPessoa),
    fiadores: db.pessoas.filter((p) => p.papeis.includes('fiador')).map(valoresPessoa),
    contratos: [...db.contratos].sort((a, b) => (a.codigo ?? '').localeCompare(b.codigo ?? '')).map((c) => valoresContrato(db, c, hoje)),
    pagamentos: [...db.pagamentos].sort((a, b) => a.ref.localeCompare(b.ref) || a.data.localeCompare(b.data)).map((p) => valoresPagamento(db, p, repassados)),
  };
  return MODELO.abas.map((aba) => ({
    nome: aba.nome,
    colunas: aba.colunas.map((c) => ({ titulo: c.titulo, largura: c.largura, formato: FORMATO[c.tipo] })),
    linhas: linhasPorAba[aba.chave].map((v) => aba.colunas.map((c) => v[c.chave] ?? null)),
  }));
}
