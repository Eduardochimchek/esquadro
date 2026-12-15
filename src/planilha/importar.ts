// Importação da planilha do Excel para o cadastro.
//
// 1. lerPlanilha(): acha cada aba pelo nome, a linha de títulos (a ordem das colunas não importa)
//    e as linhas preenchidas (ignora a linha de dicas, a de EXEMPLO e linhas só com o código).
// 2. planejarImportacao(): converte e confere tudo, sem gravar. Devolve o banco novo, o resumo,
//    os erros (linhas que ficam de fora) e os avisos (entram, mas vale conferir).
// Reimportar a mesma planilha atualiza em vez de duplicar: casa pelo código e pelo CPF/CNPJ.

import { addMeses, addMesesChave, dataBR, mesChave, mesLongo, type ISODate } from '../lib/dates';
import { moeda, parseMoeda, type Centavos } from '../lib/format';
import { documentoValido, mascaraCep, mascaraTelefone, normalizarDocumento, soDigitos } from '../lib/br';
import { parsePct } from '../lib/numeros';
import { tipoPeloNome } from '../lib/imovel';
import { serialParaISO, type AbaLida, type Celula } from '../lib/xlsx';
import { uid } from '../lib/util';
import { aluguelVigente, codigoSugerido, encargosVigentes, mesclarEncargos, mesDaMudanca, tipoDeEncargo, fimDoPrazo, numeroDaParcela, parcelaDoMes, pctTexto, primeiroVencimentoPadrao, repasseDaParcela, vencimentoDaParcela } from '../data/selectors';
import type { Contrato, Database, Encargo, Garantia, Id, Imovel, Indice, Mes, Pagamento, Papel, Pessoa, Reajuste } from '../data/types';
import { INDICES } from '../data/types';
import { MODELO, normalizarTitulo, type AbaModelo, type ChaveAba, type ColunaModelo } from './modelo';

export interface LinhaPlanilha {
  /** número da linha no Excel (1 = primeira) */
  linha: number;
  valores: Record<string, Celula>;
}

export interface Leitura {
  abas: Partial<Record<ChaveAba, LinhaPlanilha[]>>;
  /** abas do modelo que não estavam no arquivo */
  faltando: string[];
}

export interface Problema {
  aba: string;
  linha?: number;
  texto: string;
}

export interface ResumoAba {
  aba: string;
  novos: number;
  atualizados: number;
  ignorados: number;
}

export interface PlanoImportacao {
  db: Database;
  resumo: ResumoAba[];
  erros: Problema[];
  avisos: Problema[];
  total: number;
}

// ---------------- leitura ----------------

function acharAba(abas: AbaLida[], modelo: AbaModelo): AbaLida | undefined {
  const alvo = normalizarTitulo(modelo.nome);
  return abas.find((a) => normalizarTitulo(a.nome) === alvo) ?? abas.find((a) => normalizarTitulo(a.nome).startsWith(alvo.slice(0, 6)));
}

const textoDe = (c: Celula): string => (c == null ? '' : typeof c === 'string' ? c.trim() : String(c));

export function lerPlanilha(abas: AbaLida[]): Leitura {
  const leitura: Leitura = { abas: {}, faltando: [] };
  for (const modelo of MODELO.abas) {
    const aba = acharAba(abas, modelo);
    if (!aba) {
      leitura.faltando.push(modelo.nome);
      continue;
    }
    const titulos = new Map(modelo.colunas.map((c) => [normalizarTitulo(c.titulo), c.chave]));
    // linha de títulos: a que mais casa com os títulos do modelo, entre as 8 primeiras
    let melhor = -1;
    let melhorAcertos = 0;
    aba.linhas.slice(0, 8).forEach((l, i) => {
      const acertos = l.filter((c) => titulos.has(normalizarTitulo(textoDe(c)))).length;
      if (acertos > melhorAcertos) {
        melhor = i;
        melhorAcertos = acertos;
      }
    });
    if (melhor < 0 || melhorAcertos < 2) {
      leitura.faltando.push(`${modelo.nome} (sem a linha de títulos)`);
      continue;
    }
    const mapa = new Map<number, string>();
    aba.linhas[melhor].forEach((c, i) => {
      const chave = titulos.get(normalizarTitulo(textoDe(c)));
      if (chave) mapa.set(i, chave);
    });
    // colunas que o modelo já traz preenchidas (código e fórmulas automáticas) não contam como "linha usada"
    const jaVemPreenchida = new Set(modelo.colunas.filter((c) => c.tipo === 'codigo' || c.tipo === 'auto').map((c) => c.chave));
    const linhas: LinhaPlanilha[] = [];
    for (let i = melhor + 1; i < aba.linhas.length; i++) {
      const bruta = aba.linhas[i] ?? [];
      const valores: Record<string, Celula> = {};
      mapa.forEach((chave, col) => {
        const v = bruta[col];
        if (v != null && !(typeof v === 'string' && !v.trim())) valores[chave] = v;
      });
      const primeira = normalizarTitulo(textoDe(bruta[0] ?? null));
      if (primeira === 'dica' || primeira === 'exemplo' || primeira.startsWith('como preencher')) continue;
      if (normalizarTitulo(textoDe(valores.codigo ?? null)) === 'exemplo') continue;
      // linha vazia ou só com o código pré-preenchido
      // (linha começada e não terminada segue adiante e vira erro "falta preencher")
      if (!Object.keys(valores).some((k) => !jaVemPreenchida.has(k))) continue;
      linhas.push({ linha: i + 1, valores });
    }
    leitura.abas[modelo.chave] = linhas;
  }
  return leitura;
}

const mesBR = (m: Mes) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;

/**
 * Condomínio e IPTU da planilha num contrato que já existe: casa pelo nome com os do sistema; com
 * aluguel já pago, o valor novo vale deste mês em diante (os meses pagos ficam como eram).
 * Em branco, fica o que estava; outros encargos do sistema (seguro, por exemplo) continuam.
 */
function encargosDaPlanilha(antigo: Contrato | undefined, colunas: { condominio?: Centavos; iptu?: Centavos }, pagamentos: Pagamento[], mesHoje: Mes): Encargo[] {
  const nomes = { condominio: 'Condomínio', iptu: 'IPTU' } as const;
  const tipos = ['condominio', 'iptu'] as const;
  if (!antigo) return tipos.filter((t) => colunas[t]).map((t) => ({ id: uid('e'), descricao: nomes[t], valor: colunas[t]! }));
  // casa pelo começo do nome, igual à exportação (que soma os do mesmo tipo); coluna em branco: fica o que estava
  const vigentes = encargosVigentes(antigo);
  let novos = [...vigentes];
  let mudou = false;
  for (const t of tipos) {
    const valor = colunas[t];
    if (valor == null) continue;
    const doTipo = vigentes.filter((e) => tipoDeEncargo(e.descricao) === t);
    if (doTipo.reduce((s, e) => s + e.valor, 0) === valor) continue;
    mudou = true;
    novos = novos.filter((e) => !doTipo.includes(e));
    if (valor > 0) novos.push({ id: doTipo[0]?.id ?? uid('e'), descricao: doTipo[0]?.descricao ?? nomes[t], valor });
  }
  if (!mudou) return antigo.encargos;
  const pagos = pagamentos.filter((p) => p.contratoId === antigo.id);
  return pagos.length ? mesclarEncargos(antigo.encargos, novos, mesDaMudanca(pagos, mesHoje)) : novos;
}

/** Mês em que passou a valer o reajuste do último aniversário até hoje (undefined se ainda não fez um ano). */
function ultimoAniversarioAte(c: Contrato, hoje: ISODate): Mes | undefined {
  if (addMeses(c.inicio, 12) > hoje) return undefined;
  let k = 1;
  while (k < 100 && addMeses(c.inicio, 12 * (k + 1)) <= hoje) k++;
  return mesChave(vencimentoDaParcela(c, 12 * k + 1));
}

// ---------------- conversões ----------------

class ErroCelula extends Error {}

const NENHUM = 'nenhum';

const MESES: Record<string, number> = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };

const dataExiste = (ano: number, mes: number, dia: number) => {
  const d = new Date(ano, mes - 1, dia);
  return d.getFullYear() === ano && d.getMonth() === mes - 1 && d.getDate() === dia;
};

export function converterData(v: Celula): ISODate | undefined {
  if (v == null || v === '') return undefined;
  if (typeof v === 'number') {
    // a partir de 1908 (data de nascimento antiga em célula sem formato de data também vale)
    if (v > 3000 && v < 80000) return serialParaISO(v);
    throw new ErroCelula(`"${v}" não é uma data`);
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    if (!dataExiste(Number(m[1]), Number(m[2]), Number(m[3]))) throw new ErroCelula(`a data "${s}" não existe`);
    return `${m[1]}-${m[2]}-${m[3]}`;
  }
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (m) {
    const dia = Number(m[1]);
    const mes = Number(m[2]);
    let ano = Number(m[3]);
    if (ano < 100) ano += ano < 70 ? 2000 : 1900;
    if (!dataExiste(ano, mes, dia)) throw new ErroCelula(`a data "${s}" não existe`);
    return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  }
  throw new ErroCelula(`"${s}" não é uma data (use dd/mm/aaaa)`);
}

export function converterMes(v: Celula): string | undefined {
  if (v == null || v === '') return undefined;
  if (typeof v === 'number') {
    if (v > 20000 && v < 80000) return serialParaISO(v).slice(0, 7);
    throw new ErroCelula(`"${v}" não é um mês (use mm/aaaa)`);
  }
  const s = String(v).trim().toLowerCase();
  let m = s.match(/^(\d{4})-(\d{2})/);
  if (m) {
    if (Number(m[2]) < 1 || Number(m[2]) > 12) throw new ErroCelula(`mês "${s}" inválido`);
    return `${m[1]}-${m[2]}`;
  }
  m = s.match(/^(\d{1,2})[/.-](\d{4}|\d{2})$/);
  if (m) {
    const mes = Number(m[1]);
    let ano = Number(m[2]);
    if (ano < 100) ano += 2000;
    if (mes < 1 || mes > 12) throw new ErroCelula(`mês "${s}" inválido`);
    return `${ano}-${String(mes).padStart(2, '0')}`;
  }
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) {
    if (!dataExiste(Number(m[3]), Number(m[2]), Number(m[1]))) throw new ErroCelula(`a data "${s}" não existe`);
    return `${m[3]}-${String(Number(m[2])).padStart(2, '0')}`;
  }
  m = s.normalize('NFD').replace(/[̀-ͯ]/g, '').match(/^([a-z]{3})[a-z]*\.?(?:\s*(?:\/|de|-)\s*)?(\d{4}|\d{2})$/);
  if (m && MESES[m[1]]) {
    let ano = Number(m[2]);
    if (ano < 100) ano += 2000;
    return `${ano}-${String(MESES[m[1]]).padStart(2, '0')}`;
  }
  throw new ErroCelula(`"${v}" não é um mês (use mm/aaaa)`);
}

export function converterDinheiro(v: Celula): Centavos | undefined {
  if (v == null || v === '') return undefined;
  if (typeof v === 'number') return Math.round(v * 100);
  const c = parseMoeda(String(v));
  if (!c && !/\d/.test(String(v))) throw new ErroCelula(`"${v}" não é um valor em reais`);
  return c;
}

/** Percentual na planilha: 10 (ou 10%) -> 1000 centésimos de ponto. */
export function converterPct(v: Celula): number | undefined {
  if (v == null || v === '') return undefined;
  const p = parsePct(typeof v === 'number' ? v : String(v));
  if (p == null) throw new ErroCelula(`"${v}" não é um percentual`);
  return p;
}

function converterNumero(v: Celula, inteiro: boolean): number | undefined {
  if (v == null || v === '') return undefined;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.').replace(/[^\d.-]/g, ''));
  if (!Number.isFinite(n)) throw new ErroCelula(`"${v}" não é um número`);
  return inteiro ? Math.round(n) : n;
}

/** CPF/CNPJ: o Excel guarda número e perde o zero da frente; devolvemos o zero. */
export function converterDocumento(v: Celula): string | undefined {
  if (v == null || v === '') return undefined;
  if (typeof v === 'number') {
    const s = String(Math.round(v));
    return s.length <= 11 ? s.padStart(11, '0') : s.padStart(14, '0');
  }
  const n = normalizarDocumento(String(v));
  if (/^\d+$/.test(n) && n.length < 11) return n.padStart(11, '0');
  if (/^\d+$/.test(n) && n.length > 11 && n.length < 14) return n.padStart(14, '0');
  return n || undefined;
}

function converterLista(v: Celula, lista: string): string | undefined {
  if (v == null || v === '') return undefined;
  const alvo = normalizarTitulo(String(v));
  if (lista === 'simNao' && /^(s|x|1|ok)$/.test(alvo)) return 'Sim';
  if (lista === 'simNao' && /^(n|0)$/.test(alvo)) return 'Não';
  const opcoes = MODELO.listas[lista] ?? [];
  const achou = opcoes.find((o) => normalizarTitulo(o) === alvo) ?? opcoes.find((o) => normalizarTitulo(o).startsWith(alvo) && alvo.length >= 3);
  if (!achou) throw new ErroCelula(`"${v}" não está na lista (${opcoes.slice(0, 6).join(', ')}${opcoes.length > 6 ? '...' : ''})`);
  return achou;
}

type Convertido = Record<string, string | number | undefined>;

function converterLinha(aba: AbaModelo, l: LinhaPlanilha, erros: Problema[]): Convertido | null {
  const r: Convertido = {};
  let ok = true;
  for (const col of aba.colunas) {
    const v = l.valores[col.chave];
    let convertida = true;
    try {
      r[col.chave] = converterCelula(col, v ?? null);
    } catch (e) {
      if (!(e instanceof ErroCelula)) throw e;
      erros.push({ aba: aba.nome, linha: l.linha, texto: `${col.titulo}: ${e.message}` });
      ok = false;
      convertida = false;
    }
    if (col.obrigatorio && convertida && (r[col.chave] == null || r[col.chave] === '')) {
      erros.push({ aba: aba.nome, linha: l.linha, texto: `falta preencher "${col.titulo}"` });
      ok = false;
    }
  }
  return ok ? r : null;
}

function converterCelula(col: ColunaModelo, v: Celula): string | number | undefined {
  if (v == null || v === '') return undefined;
  switch (col.tipo) {
    case 'codigo':
      return textoDe(v).toUpperCase();
    case 'texto':
    case 'ref':
      return textoDe(v) || undefined;
    case 'auto':
      return undefined;
    case 'lista':
      return converterLista(v, col.lista ?? '');
    case 'documento':
      return converterDocumento(v);
    case 'telefone': {
      const d = soDigitos(textoDe(v)).replace(/^55(?=\d{10,11}$)/, '');
      return d ? mascaraTelefone(d) : undefined;
    }
    case 'cep': {
      const d = typeof v === 'number' ? String(v).padStart(8, '0') : soDigitos(textoDe(v));
      return d ? mascaraCep(d) : undefined;
    }
    case 'data':
      return converterData(v);
    case 'mes':
      // "Aluguéis pagos até": "Nenhum" = cobrar desde o 1º aluguel
      if (col.chave === 'emDiaAte' && /^(nenhum|-)$/i.test(textoDe(v))) return NENHUM;
      return converterMes(v);
    case 'dinheiro':
      return converterDinheiro(v);
    case 'pct':
      return converterPct(v);
    case 'inteiro':
      return converterNumero(v, true);
    case 'numero':
      return converterNumero(v, false);
  }
}

// ---------------- planejamento ----------------

const s = (v: string | number | undefined): string | undefined => (v == null || v === '' ? undefined : String(v));
const n = (v: string | number | undefined): number | undefined => (typeof v === 'number' ? v : undefined);

/** Junta mantendo o que já existe quando a célula veio vazia. */
function mesclar<T extends object>(antigo: T | undefined, novo: Partial<T>): T {
  const r: Record<string, unknown> = { ...(antigo ?? {}) };
  for (const [k, v] of Object.entries(novo)) {
    if (v === undefined) continue;
    if (v && typeof v === 'object' && !Array.isArray(v) && r[k] && typeof r[k] === 'object') r[k] = mesclar(r[k] as object, v as object);
    else r[k] = v;
  }
  return r as T;
}

function tipoPessoa(v: string | undefined, doc: string | undefined): 'PF' | 'PJ' {
  if (v === 'Jurídica') return 'PJ';
  if (v === 'Física') return 'PF';
  return doc && doc.length === 14 ? 'PJ' : 'PF';
}

const GARANTIAS: Record<string, Garantia> = {
  Fiador: 'fiador',
  Caução: 'caucao',
  'Seguro fiança': 'seguro-fianca',
  'Título de capitalização': 'titulo',
  'Fiança bancária': 'fianca-bancaria',
  'Sem garantia': 'nenhuma',
};

export function planejarImportacao(atual: Database, leitura: Leitura, hoje: ISODate): PlanoImportacao {
  const erros: Problema[] = [];
  const avisos: Problema[] = [];
  const resumo: ResumoAba[] = [];
  const agora = new Date().toISOString();

  const pessoas = [...atual.pessoas];
  const imoveis = [...atual.imoveis];
  const contratos = [...atual.contratos];
  const pagamentos = [...atual.pagamentos];

  // mapas por aba: código da planilha -> id no sistema
  const codigos: Record<ChaveAba, Map<string, Id>> = {
    proprietarios: new Map(),
    imoveis: new Map(),
    inquilinos: new Map(),
    fiadores: new Map(),
    contratos: new Map(),
    pagamentos: new Map(),
  };

  const abaDe = (k: ChaveAba) => MODELO.abas.find((a) => a.chave === k)!;

  // Códigos que aparecem em cada aba (para não dar a um cadastro novo um código que a planilha ainda vai usar)
  // e os das linhas que ficaram de fora (quem aponta para elas não pode cair num cadastro antigo de mesmo código).
  const naPlanilha = {} as Record<ChaveAba, Set<string>>;
  const deFora = {} as Record<ChaveAba, Set<string>>;
  for (const a of MODELO.abas) {
    naPlanilha[a.chave] = new Set((leitura.abas[a.chave] ?? []).map((l) => textoDe(l.valores.codigo ?? null).toUpperCase()).filter(Boolean));
    deFora[a.chave] = new Set();
  }
  /** Código livre: nem no sistema nem na planilha. */
  const codigoLivre = (lista: { codigo?: string }[], prefixo: string, chave: ChaveAba): string => {
    const usados = [...lista, ...[...naPlanilha[chave]].map((codigo) => ({ codigo }))];
    return codigoSugerido(usados, prefixo);
  };
  /** Referência a uma linha que ficou de fora por erro: explica em vez de procurar no sistema. */
  const refDeFora = (chave: ChaveAba, ref: string): string | undefined => {
    const t = ref.trim().toUpperCase();
    return deFora[chave].has(t) && !codigos[chave].has(t) ? `${t} ficou de fora (tem erro na aba ${abaDe(chave).nome}); corrija lá e importe de novo` : undefined;
  };
  const ficouDeFora = (chave: ChaveAba, l: LinhaPlanilha) => {
    const c = textoDe(l.valores.codigo ?? null).toUpperCase();
    if (c) deFora[chave].add(c);
  };

  // ---- pessoas (proprietários, inquilinos, fiadores) ----
  const papelDaAba: Partial<Record<ChaveAba, Papel>> = { proprietarios: 'proprietario', inquilinos: 'inquilino', fiadores: 'fiador' };
  const PREFIXO_DA_ABA = { proprietarios: 'PRO', inquilinos: 'INQ', fiadores: 'FIA' } as const;
  for (const chave of ['proprietarios', 'inquilinos', 'fiadores'] as const) {
    const aba = abaDe(chave);
    const linhas = leitura.abas[chave] ?? [];
    const r: ResumoAba = { aba: aba.nome, novos: 0, atualizados: 0, ignorados: 0 };
    const papel = papelDaAba[chave]!;
    const vistos = new Set<string>();
    for (const l of linhas) {
      const v = converterLinha(aba, l, erros);
      if (!v) {
        r.ignorados++;
        ficouDeFora(chave, l);
        continue;
      }
      const codigo = s(v.codigo)!;
      if (vistos.has(codigo)) {
        erros.push({ aba: aba.nome, linha: l.linha, texto: `código ${codigo} repetido na aba` });
        r.ignorados++;
        continue;
      }
      vistos.add(codigo);
      const documento = s(v.documento);
      if (documento && !documentoValido(documento)) avisos.push({ aba: aba.nome, linha: l.linha, texto: `CPF/CNPJ ${documento} não confere (dígito verificador). Entrou assim mesmo; corrija depois.` });
      const conjugeCpf = s(v.conjugeCpf);
      let taxa = n(v.taxaAdministracao);
      if (taxa != null && (taxa < 0 || taxa > 10000)) {
        avisos.push({ aba: aba.nome, linha: l.linha, texto: `taxa de administração de ${pctTexto(taxa)} está fora do razoável e foi ignorada (fica a que já estava; sem nenhuma, vale a padrão do escritório)` });
        taxa = undefined;
      }
      const endereco = {
        cep: s(v.cep),
        logradouro: s(v.logradouro),
        numero: s(v.numero),
        complemento: s(v.complemento),
        bairro: s(v.bairro),
        cidade: s(v.cidade),
        uf: s(v.uf),
      };
      const dados: Partial<Pessoa> = {
        codigo,
        nome: s(v.nome),
        tipo: tipoPessoa(s(v.tipo), documento),
        documento,
        rg: s(v.rg),
        orgaoEmissor: s(v.orgaoEmissor),
        nascimento: s(v.nascimento),
        estadoCivil: s(v.estadoCivil),
        profissao: s(v.profissao),
        nacionalidade: s(v.nacionalidade),
        representante: s(v.representante),
        telefone: s(v.telefone),
        whatsapp: s(v.whatsapp),
        email: s(v.email)?.toLowerCase(),
        renda: n(v.renda),
        empregador: s(v.empregador),
        conjugeNome: s(v.conjugeNome),
        conjugeCpf,
        emergenciaNome: s(v.emergenciaNome),
        emergenciaTelefone: s(v.emergenciaTelefone),
        imovelGarantia: s(v.imovelGarantia),
        taxaAdministracao: taxa,
        obs: s(v.obs),
        endereco: Object.values(endereco).some(Boolean) ? endereco : undefined,
        banco:
          v.banco || v.agencia || v.conta || v.pix
            ? { banco: s(v.banco), agencia: s(v.agencia), conta: s(v.conta), tipoConta: s(v.tipoConta), pix: s(v.pix) }
            : undefined,
      };
      // casa com quem já existe: mesmo CPF/CNPJ; ou mesmo código com o mesmo papel, desde que seja a mesma
      // pessoa (o cadastro pela tela também numera PRO-001, INQ-001...: código igual não basta)
      let idx = documento ? pessoas.findIndex((p) => p.documento === documento) : -1;
      if (idx < 0) {
        const porCodigo = pessoas.findIndex((p) => p.codigo?.toUpperCase() === codigo && p.papeis.includes(papel));
        if (porCodigo >= 0) {
          const outro = pessoas[porCodigo];
          const mesma = documento && outro.documento ? false : normalizarTitulo(outro.nome) === normalizarTitulo(s(v.nome) ?? '');
          if (mesma) idx = porCodigo;
          else {
            dados.codigo = codigoLivre(pessoas, PREFIXO_DA_ABA[chave], chave);
            avisos.push({ aba: aba.nome, linha: l.linha, texto: `o código ${codigo} já é de ${outro.nome} no sistema; ${dados.nome} entrou como ${dados.codigo}` });
          }
        }
      }
      if (idx >= 0) {
        const antigo = pessoas[idx];
        const novo = mesclar(antigo, { ...dados, codigo: antigo.codigo ?? codigo });
        novo.papeis = antigo.papeis.includes(papel) ? antigo.papeis : [...antigo.papeis, papel];
        novo.atualizadoEm = agora;
        pessoas[idx] = novo;
        codigos[chave].set(codigo, antigo.id);
        r.atualizados++;
      } else {
        const p: Pessoa = { ...(dados as Pessoa), id: uid('p'), papeis: [papel], criadoEm: agora };
        pessoas.push(p);
        codigos[chave].set(codigo, p.id);
        r.novos++;
      }
    }
    resumo.push(r);
  }

  /** Acha a pessoa pelo código da aba, CPF/CNPJ ou nome exato. */
  const acharPessoa = (chave: ChaveAba, papel: Papel, ref: string): Id | undefined => {
    const t = ref.trim().toUpperCase();
    if (refDeFora(chave, t)) return undefined;
    const porCodigo = codigos[chave].get(t) ?? pessoas.find((p) => p.codigo?.toUpperCase() === t && p.papeis.includes(papel))?.id;
    if (porCodigo) return porCodigo;
    const doc = normalizarDocumento(ref);
    if (doc.length >= 11) {
      const p = pessoas.find((x) => x.documento === doc);
      if (p) return p.id;
    }
    const nome = normalizarTitulo(ref);
    return pessoas.find((x) => normalizarTitulo(x.nome) === nome && x.papeis.includes(papel))?.id;
  };

  // ---- imóveis ----
  {
    const aba = abaDe('imoveis');
    /** tipo deduzido do nome curto -> quantos imóveis */
    const tiposPeloNome = new Map<string, number>();
    const r: ResumoAba = { aba: aba.nome, novos: 0, atualizados: 0, ignorados: 0 };
    const vistos = new Set<string>();
    for (const l of leitura.abas.imoveis ?? []) {
      const v = converterLinha(aba, l, erros);
      if (!v) {
        r.ignorados++;
        ficouDeFora('imoveis', l);
        continue;
      }
      const codigo = s(v.codigo)!;
      if (vistos.has(codigo)) {
        erros.push({ aba: aba.nome, linha: l.linha, texto: `código ${codigo} repetido na aba` });
        r.ignorados++;
        continue;
      }
      vistos.add(codigo);
      const proprietarioId = acharPessoa('proprietarios', 'proprietario', s(v.proprietario)!);
      if (!proprietarioId) {
        erros.push({ aba: aba.nome, linha: l.linha, texto: refDeFora('proprietarios', s(v.proprietario)!) ?? `proprietário "${v.proprietario}" não está na aba Proprietários` });
        r.ignorados++;
        ficouDeFora('imoveis', l);
        continue;
      }
      const situacao = s(v.situacao);
      const fin = (s(v.finalidade) ?? 'Residencial').toLowerCase() as Imovel['finalidade'];
      const dados: Partial<Imovel> = {
        codigo,
        proprietarioId,
        apelido: s(v.apelido),
        tipo: s(v.tipo),
        finalidade: fin,
        endereco: { cep: s(v.cep), logradouro: s(v.logradouro), numero: s(v.numero), complemento: s(v.complemento), bairro: s(v.bairro), cidade: s(v.cidade), uf: s(v.uf) },
        areaM2: n(v.areaM2),
        quartos: n(v.quartos),
        banheiros: n(v.banheiros),
        vagas: n(v.vagas),
        matricula: s(v.matricula),
        inscricaoIptu: s(v.inscricaoIptu),
        codigoAgua: s(v.codigoAgua),
        codigoLuz: s(v.codigoLuz),
        aluguelPedido: n(v.aluguelPedido),
        condominio: n(v.condominio),
        iptuAnual: n(v.iptuAnual),
        indisponivel: situacao && situacao !== 'Disponível' ? situacao : undefined,
        descricao: s(v.descricao),
        obs: s(v.obs),
      };
      // coluna Tipo em branco: o nome curto costuma dizer ("KITINETE - 001", "SALA COMERCIAL 002")
      const peloNome = dados.tipo ? undefined : tipoPeloNome(dados.apelido);
      let idx = imoveis.findIndex((i) => i.codigo?.toUpperCase() === codigo);
      if (idx >= 0) {
        // mesmo código, mas outro imóvel (nome e endereço diferentes): é cadastro novo
        const outro = imoveis[idx];
        const end = (e?: { logradouro?: string; numero?: string }) => normalizarTitulo(`${e?.logradouro ?? ''} ${e?.numero ?? ''}`);
        const mesmo = normalizarTitulo(outro.apelido) === normalizarTitulo(dados.apelido ?? '') || (!!end(outro.endereco).trim() && end(outro.endereco) === end(dados.endereco));
        if (!mesmo) {
          dados.codigo = codigoLivre(imoveis, 'IMO', 'imoveis');
          avisos.push({ aba: aba.nome, linha: l.linha, texto: `o código ${codigo} já é de ${outro.apelido} no sistema; ${dados.apelido} entrou como ${dados.codigo}` });
          idx = -1;
        }
      }
      if (idx >= 0) {
        const novo = mesclar(imoveis[idx], dados);
        // "Casa" também é o padrão de quem subiu a planilha sem o tipo: o nome corrige
        if (peloNome && peloNome !== 'Casa' && novo.tipo === 'Casa') {
          novo.tipo = peloNome;
          tiposPeloNome.set(peloNome, (tiposPeloNome.get(peloNome) ?? 0) + 1);
        }
        if (!situacao || situacao === 'Disponível') novo.indisponivel = undefined;
        // mantém o detalhe escrito no sistema ("Em reforma (telhado)") quando a planilha diz o mesmo
        else if (imoveis[idx].indisponivel?.toLowerCase().startsWith(situacao.toLowerCase())) novo.indisponivel = imoveis[idx].indisponivel;
        novo.atualizadoEm = agora;
        imoveis[idx] = novo;
        codigos.imoveis.set(codigo, novo.id);
        r.atualizados++;
      } else {
        if (peloNome) tiposPeloNome.set(peloNome, (tiposPeloNome.get(peloNome) ?? 0) + 1);
        const im = { ...dados, tipo: dados.tipo || peloNome || 'Casa', id: uid('i'), fotos: [], criadoEm: agora } as Imovel;
        imoveis.push(im);
        codigos.imoveis.set(codigo, im.id);
        r.novos++;
      }
    }
    if (tiposPeloNome.size) {
      const lista = [...tiposPeloNome].map(([tipo, quantos]) => `${tipo} (${quantos})`).join(', ');
      avisos.push({ aba: aba.nome, texto: `coluna Tipo em branco: usei o nome curto do imóvel para preencher. ${lista}. Confira.` });
    }
    resumo.push(r);
  }

  // Primeiro mês com pagamento na aba Pagamentos, por código de contrato: sem "Aluguéis pagos até",
  // os meses antes dele contam como acertados antes do sistema (ninguém digita anos de histórico).
  const primeiroPagoNaPlanilha = new Map<string, Mes>();
  for (const l of leitura.abas.pagamentos ?? []) {
    const cod = textoDe(l.valores.contrato ?? null).toUpperCase();
    let mes: Mes | undefined;
    try {
      mes = converterMes(l.valores.mes ?? null);
    } catch {
      mes = undefined;
    }
    if (cod && mes && (!primeiroPagoNaPlanilha.has(cod) || mes < primeiroPagoNaPlanilha.get(cod)!)) primeiroPagoNaPlanilha.set(cod, mes);
  }
  const mesHoje = mesChave(hoje);
  const semHistorico: string[] = [];

  // ---- contratos ----
  {
    const aba = abaDe('contratos');
    const r: ResumoAba = { aba: aba.nome, novos: 0, atualizados: 0, ignorados: 0 };
    const vistos = new Set<string>();
    for (const l of leitura.abas.contratos ?? []) {
      const v = converterLinha(aba, l, erros);
      if (!v) {
        r.ignorados++;
        ficouDeFora('contratos', l);
        continue;
      }
      let codigo = s(v.codigo)!;
      const falha = (texto: string) => {
        erros.push({ aba: aba.nome, linha: l.linha, texto });
        r.ignorados++;
        ficouDeFora('contratos', l);
      };
      if (vistos.has(codigo)) {
        falha(`código ${codigo} repetido na aba`);
        continue;
      }
      vistos.add(codigo);
      const refImovel = s(v.imovel)!.toUpperCase();
      const porApelido = imoveis.filter((i) => normalizarTitulo(i.apelido) === normalizarTitulo(refImovel));
      const imovelId =
        codigos.imoveis.get(refImovel) ?? imoveis.find((i) => i.codigo?.toUpperCase() === refImovel)?.id ?? (porApelido.length === 1 ? porApelido[0].id : undefined);
      if (!imovelId || refDeFora('imoveis', refImovel)) {
        falha(refDeFora('imoveis', refImovel) ?? `imóvel "${v.imovel}" não está na aba Imóveis`);
        continue;
      }
      const inquilinoId = acharPessoa('inquilinos', 'inquilino', s(v.inquilino)!);
      if (!inquilinoId) {
        falha(refDeFora('inquilinos', s(v.inquilino)!) ?? `inquilino "${v.inquilino}" não está na aba Inquilinos`);
        continue;
      }
      const fiadorIds: Id[] = [];
      let fiadorRuim = '';
      for (const parte of (s(v.fiador) ?? '').split(/[,;/]| e /).map((x) => x.trim()).filter(Boolean)) {
        const id = acharPessoa('fiadores', 'fiador', parte);
        if (id) fiadorIds.push(id);
        else fiadorRuim = parte;
      }
      if (fiadorRuim) {
        falha(refDeFora('fiadores', fiadorRuim) ?? `fiador "${fiadorRuim}" não está na aba Fiadores`);
        continue;
      }
      const inicio = s(v.inicio)!;
      const prazoMeses = n(v.prazoMeses)!;
      if (prazoMeses < 1 || prazoMeses > 600) {
        falha('prazo em meses deve ficar entre 1 e 600');
        continue;
      }
      const dia = n(v.diaVencimento)!;
      if (dia < 1 || dia > 31) {
        falha('dia do vencimento deve ficar entre 1 e 31');
        continue;
      }
      const fim = s(v.fim) ?? fimDoPrazo(inicio, prazoMeses);
      if (fim < inicio) {
        falha('o término está antes do início');
        continue;
      }
      const atualValor = n(v.aluguelAtual)!;
      if (!(atualValor > 0)) {
        falha('aluguel atual precisa ser maior que zero');
        continue;
      }
      const inicial = n(v.aluguelInicial);
      const ultimoReajuste = s(v.ultimoReajuste);
      const indice = (s(v.indice) ?? 'IGP-M') as Indice;
      if (!INDICES.includes(indice)) {
        falha(`índice "${indice}" desconhecido`);
        continue;
      }
      // percentuais fora do razoável (10 no lugar de 10%, por exemplo, já vira 10%; 1000% é engano)
      const pctFora = (
        [
          ['multa por atraso', n(v.multaAtraso), 10000],
          ['juros ao mês', n(v.jurosMes), 1000],
          ['taxa de administração', n(v.taxaAdministracao), 10000],
        ] as const
      ).find(([, x, max]) => x != null && (x < 0 || x > max));
      if (pctFora) {
        falha(`${pctFora[0]} de ${pctTexto(pctFora[1]!)} está fora do razoável (máximo ${pctTexto(pctFora[2])})`);
        continue;
      }
      if (n(v.multaRescisoria) != null && (n(v.multaRescisoria)! < 0 || n(v.multaRescisoria)! > 12)) {
        falha('multa rescisória é em número de aluguéis, entre 0 e 12');
        continue;
      }
      const colunasEncargo = { condominio: n(v.condominio), iptu: n(v.iptu) };

      let idx = contratos.findIndex((c) => c.codigo?.toUpperCase() === codigo);
      // mesmo código, mas outro imóvel ou outro inquilino: é contrato novo (a tela também numera CON-001...)
      if (idx >= 0 && (contratos[idx].imovelId !== imovelId || contratos[idx].inquilinoId !== inquilinoId)) {
        const novoCodigo = codigoLivre(contratos, 'CON', 'contratos');
        avisos.push({ aba: aba.nome, linha: l.linha, texto: `o código ${codigo} já é de outro contrato no sistema; este entrou como ${novoCodigo}` });
        idx = -1;
        codigo = novoCodigo;
      }
      const codigoNaPlanilha = s(v.codigo)!;
      const antigo = idx >= 0 ? contratos[idx] : undefined;
      // célula em branco num contrato que já existe: fica o que está no sistema (a planilha pode ser antiga)
      const fiadores = fiadorIds.length ? fiadorIds : (antigo?.fiadorIds ?? []);
      let garantia: Garantia = GARANTIAS[s(v.garantia) ?? ''] ?? antigo?.garantia ?? (fiadores.length ? 'fiador' : 'nenhuma');
      if (garantia === 'fiador' && !fiadores.length) {
        avisos.push({ aba: aba.nome, linha: l.linha, texto: 'garantia "Fiador" sem código de fiador; ficou "Sem garantia"' });
        garantia = 'nenhuma';
      }
      // a planilha encerra contrato, mas não reabre o que foi encerrado no sistema
      let encerradoEm = s(v.situacao) === 'Encerrado' ? (s(v.encerradoEm) ?? antigo?.encerradoEm ?? fim) : (s(v.encerradoEm) ?? antigo?.encerradoEm);
      if (s(v.situacao) === 'Encerrado' && !v.encerradoEm && !antigo?.encerradoEm) avisos.push({ aba: aba.nome, linha: l.linha, texto: 'contrato encerrado sem data de encerramento; usei a data de término' });
      if (s(v.situacao) === 'Ativo' && antigo?.encerradoEm && !s(v.encerradoEm))
        avisos.push({ aba: aba.nome, linha: l.linha, texto: `${codigo} está encerrado no sistema e continua encerrado; para reabrir, use "Desfazer encerramento" no contrato` });
      if (encerradoEm && encerradoEm < inicio) encerradoEm = inicio;
      // 1º vencimento: o da planilha; senão o que já estava, se o início e o dia não mudaram
      const mesmoCalendario = antigo && antigo.inicio === inicio && antigo.diaVencimento === dia;
      const primeiroVencimento = s(v.primeiroVencimento) ?? (mesmoCalendario ? antigo.primeiroVencimento : primeiroVencimentoPadrao(inicio, dia));
      // como na tela: o início novo não pode deixar aluguel já pago antes do 1º vencimento
      const escondido = antigo && pagamentos.filter((p) => p.contratoId === antigo.id && p.ref < mesChave(primeiroVencimento)).sort((a, b) => a.ref.localeCompare(b.ref))[0];
      if (escondido) {
        falha(`há pagamento do aluguel de ${mesBR(escondido.ref)}, antes do 1º vencimento que o início novo daria (${dataBR(primeiroVencimento)}); confira o início ou preencha o 1º vencimento`);
        continue;
      }
      // aluguéis acertados antes do sistema: o que a planilha diz; senão o que já estava; senão o mês
      // antes do primeiro pagamento da aba Pagamentos; sem pagamento nenhum, até o mês passado
      const primeiroMes = mesChave(primeiroVencimento);
      let emDiaAte = s(v.emDiaAte) === NENHUM ? undefined : (s(v.emDiaAte) ?? antigo?.emDiaAte);
      if (!s(v.emDiaAte) && !antigo) {
        const pago = primeiroPagoNaPlanilha.get(codigoNaPlanilha.toUpperCase());
        if (pago) emDiaAte = addMesesChave(pago, -1);
        else if (primeiroMes < mesHoje) {
          emDiaAte = addMesesChave(mesHoje, -1);
          semHistorico.push(codigoNaPlanilha);
        }
      }
      if (emDiaAte && emDiaAte > mesHoje) emDiaAte = mesHoje;
      if (emDiaAte && emDiaAte < primeiroMes) emDiaAte = undefined;
      const base: Contrato = {
        id: antigo?.id ?? uid('c'),
        codigo,
        imovelId,
        inquilinoId,
        fiadorIds: fiadores,
        finalidade: ((s(v.finalidade) ?? 'Residencial').toLowerCase() as Contrato['finalidade']) || 'residencial',
        inicio,
        prazoMeses,
        fim,
        // contrato que já existe: o valor de origem e os reajustes ficam (senão os meses pagos mudariam);
        // diferença no aluguel atual vira reajuste novo, logo abaixo
        aluguel: antigo ? antigo.aluguel : inicial && inicial !== atualValor ? inicial : atualValor,
        diaVencimento: dia,
        primeiroVencimento,
        indice,
        reajusteBase: ultimoReajuste ?? antigo?.reajusteBase,
        emDiaAte,
        garantia,
        garantiaValor: n(v.garantiaValor) ?? antigo?.garantiaValor,
        garantiaDetalhe: s(v.garantiaDetalhe) ?? antigo?.garantiaDetalhe,
        garantiaVence: s(v.garantiaVence) ?? antigo?.garantiaVence,
        seguroIncendioVence: s(v.seguroIncendioVence) ?? antigo?.seguroIncendioVence,
        multaAtraso: n(v.multaAtraso) ?? antigo?.multaAtraso ?? atual.empresa.multaPadrao,
        jurosMes: n(v.jurosMes) ?? antigo?.jurosMes ?? atual.empresa.jurosPadrao,
        multaRescisoria: n(v.multaRescisoria) ?? antigo?.multaRescisoria ?? 3,
        taxaAdministracao: n(v.taxaAdministracao) ?? antigo?.taxaAdministracao,
        encargos: encargosDaPlanilha(antigo, colunasEncargo, pagamentos, mesHoje),
        reajustes: antigo?.reajustes ?? [],
        encerradoEm,
        motivoEncerramento: antigo?.motivoEncerramento,
        obs: s(v.obs) ?? antigo?.obs,
        criadoEm: antigo?.criadoEm ?? agora,
        atualizadoEm: antigo ? agora : undefined,
      };
      // valor de hoje diferente do inicial: registra o reajuste que levou até ele
      if (!antigo && inicial && inicial !== atualValor) {
        const aniversario = ultimoAniversarioAte(base, hoje);
        const aPartirDe = ultimoReajuste ?? aniversario ?? mesHoje;
        if (!ultimoReajuste && !aniversario)
          avisos.push({ aba: aba.nome, linha: l.linha, texto: `${codigo} ainda não fez um ano e o aluguel atual é diferente do inicial: o valor atual vale de ${mesLongo(mesHoje)} em diante (preencha "Último reajuste" se foi antes)` });
        if (!base.reajustes.some((x) => x.aPartirDe === aPartirDe && x.valorNovo === atualValor)) {
          const rj: Reajuste = {
            id: uid('r'),
            aPartirDe,
            valorAnterior: inicial,
            valorNovo: atualValor,
            indice: `${indice} (planilha)`,
            percentual: Math.round(((atualValor - inicial) / inicial) * 10000),
            registradoEm: agora,
          };
          base.reajustes = [...base.reajustes.filter((x) => x.aPartirDe !== aPartirDe), rj].sort((a, b) => a.aPartirDe.localeCompare(b.aPartirDe));
        }
        if (!ultimoReajuste) base.reajusteBase = addMesesChave(aPartirDe, -1);
      } else if (antigo && aluguelVigente(base, mesHoje) !== atualValor) {
        // o aluguel atual mudou: vira reajuste a partir do "Último reajuste" (se for depois de todos os
        // já registrados) ou deste mês; os reajustes do sistema e os meses antes ficam como estavam
        const ultimoRegistrado = antigo.reajustes.at(-1)?.aPartirDe ?? antigo.reajusteBase ?? '';
        const aPartirDe = ultimoReajuste && ultimoReajuste > ultimoRegistrado && ultimoReajuste <= mesHoje ? ultimoReajuste : mesHoje;
        const anterior = aluguelVigente(base, addMesesChave(aPartirDe, -1));
        base.reajustes = [
          ...base.reajustes.filter((x) => x.aPartirDe < aPartirDe),
          { id: uid('r'), aPartirDe, valorAnterior: anterior, valorNovo: atualValor, indice: `${indice} (planilha)`, percentual: Math.round(((atualValor - anterior) / anterior) * 10000), registradoEm: agora },
        ];
        avisos.push({ aba: aba.nome, linha: l.linha, texto: `${codigo}: aluguel de ${moeda(anterior)} para ${moeda(atualValor)} registrado como reajuste a partir de ${mesLongo(aPartirDe)} (os meses antes ficam como estavam)` });
      }
      // dois contratos ativos no mesmo imóvel ao mesmo tempo
      const fimNovo = encerradoEm ?? '9999-12-31';
      const conflito = contratos.find((c) => c.id !== base.id && c.imovelId === imovelId && c.inicio < fimNovo && (c.encerradoEm ?? '9999-12-31') > inicio);
      if (conflito) {
        falha(`o imóvel ${refImovel} já tem outro contrato ativo nesse período (${conflito.codigo ?? 'sem código'}); encerre o antigo na planilha`);
        continue;
      }
      if (idx >= 0) {
        contratos[idx] = base;
        r.atualizados++;
      } else {
        contratos.push(base);
        r.novos++;
      }
      codigos.contratos.set(codigoNaPlanilha, base.id);
      // papéis de quem entrou no contrato
      pessoas.forEach((p, i) => {
        if (p.id === inquilinoId && !p.papeis.includes('inquilino')) pessoas[i] = { ...p, papeis: [...p.papeis, 'inquilino'] };
        if (fiadorIds.includes(p.id) && !p.papeis.includes('fiador')) pessoas[i] = { ...pessoas[i], papeis: [...pessoas[i].papeis, 'fiador'] };
      });
    }
    resumo.push(r);
  }

  // pagamentos já repassados ao proprietário fora do sistema (viram repasse registrado no fim)
  const jaRepassados: { contratoId: Id; ref: Mes; data: ISODate; valor: Centavos }[] = [];
  // cada pagamento que já estava no sistema casa com uma linha só (duas linhas iguais são dois pagamentos)
  const doSistema = new Set(atual.pagamentos.map((p) => p.id));
  const casados = new Set<Id>();
  let repassadosPorPadrao = 0;

  // ---- pagamentos ----
  {
    const aba = abaDe('pagamentos');
    const r: ResumoAba = { aba: aba.nome, novos: 0, atualizados: 0, ignorados: 0 };
    type Linha = { l: LinhaPlanilha; v: Convertido; contratoId: Id; mes: Mes; data: ISODate; valor: Centavos; multa: Centavos; desconto: Centavos };
    const validas: Linha[] = [];
    let aindaNaoPagos = 0;
    for (const l of leitura.abas.pagamentos ?? []) {
      // linha deixada pronta para depois (só contrato e mês): ainda não é pagamento, e não é erro
      if (Object.keys(l.valores).every((k) => k === 'contrato' || k === 'mes' || aba.colunas.find((c) => c.chave === k)?.tipo === 'auto') && l.valores.contrato != null && l.valores.mes != null) {
        aindaNaoPagos++;
        continue;
      }
      const v = converterLinha(aba, l, erros);
      if (!v) {
        r.ignorados++;
        continue;
      }
      const ref = s(v.contrato)!.toUpperCase();
      const contratoId = refDeFora('contratos', ref) ? undefined : codigos.contratos.get(ref) || contratos.find((c) => c.codigo?.toUpperCase() === ref)?.id;
      if (!contratoId) {
        erros.push({ aba: aba.nome, linha: l.linha, texto: refDeFora('contratos', ref) ?? `contrato "${v.contrato}" não está na aba Contratos` });
        r.ignorados++;
        continue;
      }
      const valor = n(v.valor)!;
      const multa = n(v.multaJuros) ?? 0;
      const desconto = n(v.desconto) ?? 0;
      if (!(valor > 0) || multa < 0 || multa > valor || desconto < 0) {
        erros.push({ aba: aba.nome, linha: l.linha, texto: 'valor pago inválido (ou multa maior que o valor, ou desconto negativo)' });
        r.ignorados++;
        continue;
      }
      const data = s(v.data)!;
      if (data > hoje) {
        erros.push({ aba: aba.nome, linha: l.linha, texto: 'data do pagamento no futuro' });
        r.ignorados++;
        continue;
      }
      const mes = s(v.mes)!;
      const c = contratos.find((x) => x.id === contratoId)!;
      if (numeroDaParcela(c, mes) < 1) {
        erros.push({
          aba: aba.nome,
          linha: l.linha,
          texto: `o mês ${mesBR(mes)} é antes do 1º vencimento do contrato (${mesBR(mesChave(c.primeiroVencimento))}); use o mês em que o aluguel vence`,
        });
        r.ignorados++;
        continue;
      }
      validas.push({ l, v, contratoId, mes, data, valor, multa, desconto });
    }
    const doMesmoDia = (x: Linha) => pagamentos.filter((p) => doSistema.has(p.id) && !casados.has(p.id) && p.contratoId === x.contratoId && p.ref === x.mes && p.data === x.data);
    // 1ª passada: linha igual a um pagamento do sistema (mesmo valor); multa e desconto podem ter mudado
    const restantes: Linha[] = [];
    if (aindaNaoPagos) {
      avisos.push({
        aba: aba.nome,
        texto: `${aindaNaoPagos === 1 ? '1 linha só com contrato e mês' : `${aindaNaoPagos} linhas só com contrato e mês`}, sem data nem valor: ${aindaNaoPagos === 1 ? 'conta' : 'contam'} como ainda não pago. Quando receber, lance na tela Aluguéis.`,
      });
    }
    for (const x of validas) {
      const igual = doMesmoDia(x).find((p) => p.valor === x.valor);
      if (!igual) {
        restantes.push(x);
        continue;
      }
      casados.add(igual.id);
      if (igual.multa + igual.juros !== x.multa || igual.desconto !== x.desconto)
        pagamentos[pagamentos.indexOf(igual)] = { ...igual, multa: x.multa, juros: 0, desconto: x.desconto };
      r.atualizados++;
    }
    // 2ª passada: mesmo contrato, mês e dia com outro valor é correção; o resto é pagamento novo
    for (const { l, v, contratoId, mes, data, valor, multa, desconto } of restantes) {
      const candidatos = doMesmoDia({ l, v, contratoId, mes, data, valor, multa, desconto });
      if (candidatos.length === 1) {
        const antes = candidatos[0];
        casados.add(antes.id);
        pagamentos[pagamentos.indexOf(antes)] = { ...antes, valor, multa, juros: 0, desconto, obs: s(v.obs) ?? antes.obs };
        avisos.push({ aba: aba.nome, linha: l.linha, texto: `pagamento de ${dataBR(data)} corrigido de ${moeda(antes.valor)} para ${moeda(valor)}` });
        r.atualizados++;
        continue;
      }
      const p: Pagamento = { id: uid('pg'), contratoId, ref: mes, data, valor, multa, juros: 0, desconto, forma: s(v.forma) ?? 'Não informada', obs: s(v.obs), criadoEm: agora };
      pagamentos.push(p);
      // sem dizer nada: pagamento de mês passado já foi repassado (antes do sistema); deste mês, ainda não
      const repassado = s(v.repassado) ? s(v.repassado) === 'Sim' : mesChave(data) < mesHoje;
      if (repassado) jaRepassados.push({ contratoId, ref: mes, data, valor });
      if (repassado && !s(v.repassado)) repassadosPorPadrao++;
      r.novos++;
    }
    resumo.push(r);
  }

  if (semHistorico.length) {
    const lista = semHistorico.length > 6 ? `${semHistorico.slice(0, 6).join(', ')} e mais ${semHistorico.length - 6}` : semHistorico.join(', ');
    avisos.push({
      aba: abaDe('contratos').nome,
      texto: `${semHistorico.length === 1 ? 'O contrato' : `${semHistorico.length} contratos`} sem "Aluguéis pagos até" e sem pagamento na aba Pagamentos (${lista}): considerei pagos os aluguéis até ${mesLongo(addMesesChave(mesHoje, -1))}. Se alguém deve meses anteriores, preencha a coluna e suba de novo.`,
    });
  }

  const total = resumo.reduce((t, x) => t + x.novos + x.atualizados, 0);
  const semRepasses: Database = {
    ...atual,
    configurado: true,
    pessoas,
    imoveis,
    contratos,
    pagamentos,
  };
  // o que já foi repassado fora do sistema vira repasse registrado (senão apareceria como devido ao dono)
  // só a parte de cada pagamento marcado (o líquido dele, sem a taxa), nunca mais do que falta repassar
  const repasses = [...atual.repasses];
  const vistos = new Set<string>();
  for (const r of jaRepassados) {
    const chave = `${r.contratoId}|${r.ref}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const c = contratos.find((x) => x.id === r.contratoId);
    const parcela = c && parcelaDoMes(semRepasses, c, r.ref, hoje);
    if (!c || !parcela || parcela.recebido <= 0) continue;
    const rp = repasseDaParcela(semRepasses, c, parcela);
    const doMes = jaRepassados.filter((x) => x.contratoId === r.contratoId && x.ref === r.ref);
    const marcado = doMes.reduce((t, x) => t + x.valor, 0);
    const valor = Math.min(rp.pendente, Math.round((rp.aRepassar * marcado) / parcela.recebido));
    const data = doMes.reduce((m, x) => (x.data > m ? x.data : m), r.data);
    if (valor > 0) repasses.push({ id: uid('rp'), contratoId: c.id, ref: r.ref, data, valor, taxaPct: rp.taxaPct, obs: 'Repassado antes do sistema (planilha)', criadoEm: agora });
  }
  if (repassadosPorPadrao && !atual.empresa.imoveisProprios) {
    avisos.push({
      aba: abaDe('pagamentos').nome,
      texto: `${repassadosPorPadrao === 1 ? '1 pagamento de mês passado entrou' : `${repassadosPorPadrao} pagamentos de meses passados entraram`} como já repassados ao proprietário (coluna "Já repassado ao dono" vazia). Se algum não foi, marque Não e suba de novo.`,
    });
  }
  const db: Database = repasses.length === atual.repasses.length ? semRepasses : { ...semRepasses, repasses };
  return { db, resumo, erros, avisos, total };
}
