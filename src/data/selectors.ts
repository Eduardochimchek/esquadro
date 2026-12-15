// Leituras derivadas, puras. Parcelas, situação de contrato e imóvel, reajustes, repasses e alertas
// são calculados a partir dos fatos gravados; nada disso é salvo.

import { addDias, addMeses, addMesesChave, diaDoMes, diffDias, fimMes, mesChave, type ISODate } from '../lib/dates';
import type { Centavos } from '../lib/format';
import type { Empresa, Contrato, Database, Encargo, Id, Imovel, Lancamento, Mes, Pagamento, Pct, Pessoa, Repasse } from './types';

// ---------- índice por contrato (calculado uma vez por versão do banco) ----------

interface Indice {
  pessoas: Map<Id, Pessoa>;
  imoveis: Map<Id, Imovel>;
  contratos: Map<Id, Contrato>;
  pagamentos: Map<Id, Pagamento[]>;
  lancamentos: Map<Id, Lancamento[]>;
  repasses: Map<Id, Repasse[]>;
  contratosDoImovel: Map<Id, Contrato[]>;
}

const cache = new WeakMap<Database, Indice>();

function agrupar<T extends { contratoId: Id }>(lista: T[]): Map<Id, T[]> {
  const m = new Map<Id, T[]>();
  for (const x of lista) {
    const l = m.get(x.contratoId);
    if (l) l.push(x);
    else m.set(x.contratoId, [x]);
  }
  return m;
}

export function indice(db: Database): Indice {
  let i = cache.get(db);
  if (!i) {
    const contratosDoImovel = new Map<Id, Contrato[]>();
    for (const c of db.contratos) {
      const l = contratosDoImovel.get(c.imovelId);
      if (l) l.push(c);
      else contratosDoImovel.set(c.imovelId, [c]);
    }
    i = {
      pessoas: new Map(db.pessoas.map((p) => [p.id, p])),
      imoveis: new Map(db.imoveis.map((p) => [p.id, p])),
      contratos: new Map(db.contratos.map((p) => [p.id, p])),
      pagamentos: agrupar(db.pagamentos),
      lancamentos: agrupar(db.lancamentos),
      repasses: agrupar(db.repasses),
      contratosDoImovel,
    };
    cache.set(db, i);
  }
  return i;
}

export const pessoa = (db: Database, id?: Id) => (id ? indice(db).pessoas.get(id) : undefined);
export const imovel = (db: Database, id?: Id) => (id ? indice(db).imoveis.get(id) : undefined);
export const contrato = (db: Database, id?: Id) => (id ? indice(db).contratos.get(id) : undefined);

// ---------- percentuais ----------

/** aplica percentual em centésimos de ponto: aplicarPct(150000, 1000) = 15000 (10%) */
export const aplicarPct = (valor: Centavos, pct: Pct): Centavos => Math.round((valor * pct) / 10000);

/** 1000 -> "10%", 452 -> "4,52%" */
export function pctTexto(pct: Pct | undefined): string {
  if (pct == null) return '-';
  return `${(pct / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
}

// ---------- contrato ----------

/** Fim do prazo: início + meses - 1 dia (contrato de 12 meses a partir de 10/01 termina em 09/01 do ano seguinte). */
export const fimDoPrazo = (inicio: ISODate, meses: number): ISODate => addDias(addMeses(inicio, meses), -1);

/** Primeiro vencimento padrão: no dia escolhido, no mês seguinte ao início (aluguel pago depois de usar o mês). */
export function primeiroVencimentoPadrao(inicio: ISODate, dia: number): ISODate {
  return diaDoMes(addMesesChave(mesChave(inicio), 1), dia);
}

export function vencimentoDaParcela(c: Contrato, numero: number): ISODate {
  if (numero === 1) return c.primeiroVencimento;
  return diaDoMes(addMesesChave(mesChave(c.primeiroVencimento), numero - 1), c.diaVencimento);
}

/** Número da parcela que vence no mês `ref` (1 = primeira). Pode ser <= 0 se o mês é anterior ao contrato. */
export const numeroDaParcela = (c: Contrato, ref: Mes): number => mesesEntre(mesChave(c.primeiroVencimento), ref) + 1;

export function mesesEntre(de: Mes, ate: Mes): number {
  const [a1, m1] = de.split('-').map(Number);
  const [a2, m2] = ate.split('-').map(Number);
  return (a2 - a1) * 12 + (m2 - m1);
}

/** Aluguel que vale para o vencimento do mês `ref`, considerando os reajustes registrados. */
export function aluguelVigente(c: Contrato, ref: Mes): Centavos {
  let valor = c.aluguel;
  let melhor = '';
  for (const r of c.reajustes) {
    if (r.aPartirDe <= ref && r.aPartirDe >= melhor) {
      melhor = r.aPartirDe;
      valor = r.valorNovo;
    }
  }
  return valor;
}

/** Encargo cobrado no mês `ref` (os trocados guardam até quando valeram). */
export const encargoVale = (e: Encargo, ref: Mes): boolean => (!e.aPartirDe || e.aPartirDe <= ref) && (!e.ate || ref <= e.ate);
export const encargosDoMes = (c: Contrato, ref: Mes): Encargo[] => c.encargos.filter((e) => encargoVale(e, ref));
/** Os que valem hoje em diante (os que já foram trocados ficam só no histórico). */
export const encargosVigentes = (c: Contrato): Encargo[] => c.encargos.filter((e) => !e.ate);
export const encargosMensais = (c: Contrato, ref?: Mes): Centavos => (ref ? encargosDoMes(c, ref) : encargosVigentes(c)).reduce((s, e) => s + e.valor, 0);

/** Condomínio ou IPTU pelo começo do nome ("Condomínio do Ed. Sol", "IPTU (10x)"): as colunas da planilha. */
export function tipoDeEncargo(descricao: string): 'condominio' | 'iptu' | undefined {
  const t = descricao.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  if (t.startsWith('condom')) return 'condominio';
  if (t.startsWith('iptu')) return 'iptu';
  return undefined;
}

/** Soma dos encargos de um tipo num mês (o que vai na coluna da planilha). */
export const encargoDoTipo = (c: Contrato, tipo: 'condominio' | 'iptu', ref: Mes): Centavos =>
  encargosDoMes(c, ref)
    .filter((e) => tipoDeEncargo(e.descricao) === tipo)
    .reduce((s, e) => s + e.valor, 0);

/** Mês em que uma mudança de valor passa a valer: este mês, ou o seguinte ao último aluguel já pago (pago adiantado não muda). */
export function mesDaMudanca(pagamentosDoContrato: Pagamento[], mesHoje: Mes): Mes {
  const ultimoPago = pagamentosDoContrato.reduce((m, p) => (p.ref > m ? p.ref : m), '');
  return ultimoPago >= mesHoje ? addMesesChave(ultimoPago, 1) : mesHoje;
}

/**
 * Troca os encargos de um contrato que já tem aluguel pago sem mexer nos meses passados: o que mudou
 * ou saiu vale até o mês antes de `aPartirDe`; o novo valor (ou encargo novo) vale de `aPartirDe` em diante.
 */
export function mesclarEncargos(antigos: Encargo[], novos: Encargo[], aPartirDe: Mes): Encargo[] {
  const resultado = antigos.filter((e) => e.ate);
  for (const a of antigos.filter((e) => !e.ate)) {
    const n = novos.find((x) => x.id === a.id);
    if (n && n.valor === a.valor && n.descricao === a.descricao) {
      resultado.push(a);
      continue;
    }
    if (!a.aPartirDe || a.aPartirDe < aPartirDe) resultado.push({ ...a, ate: addMesesChave(aPartirDe, -1) });
    if (n) resultado.push({ ...n, id: `${a.id}-${aPartirDe}`, aPartirDe: a.aPartirDe && a.aPartirDe >= aPartirDe ? a.aPartirDe : aPartirDe });
  }
  for (const n of novos.filter((x) => !antigos.some((a) => a.id === x.id))) resultado.push({ ...n, aPartirDe });
  return resultado;
}

export type SituacaoContrato = 'a-iniciar' | 'vigente' | 'vencendo' | 'prazo-vencido' | 'encerrando' | 'encerrado';

export function situacaoContrato(c: Contrato, hoje: ISODate, avisoDias = 90): SituacaoContrato {
  if (c.encerradoEm && c.encerradoEm <= hoje) return 'encerrado';
  if (c.encerradoEm) return 'encerrando';
  if (c.inicio > hoje) return 'a-iniciar';
  if (c.fim < hoje) return 'prazo-vencido';
  if (diffDias(c.fim, hoje) <= avisoDias) return 'vencendo';
  return 'vigente';
}

export const ROTULO_SITUACAO_CONTRATO: Record<SituacaoContrato, string> = {
  'a-iniciar': 'Começa em breve',
  vigente: 'Em vigor',
  vencendo: 'Termina logo',
  'prazo-vencido': 'Prazo vencido',
  encerrando: 'Saída marcada',
  encerrado: 'Encerrado',
};

export const contratoAtivo = (c: Contrato, hoje: ISODate) => !c.encerradoEm || c.encerradoEm > hoje;

// ---------- parcelas ----------

export type StatusParcela = 'pago' | 'atrasado' | 'hoje' | 'parcial' | 'aberto';

export const ROTULO_STATUS: Record<StatusParcela, string> = {
  pago: 'Pago',
  atrasado: 'Em atraso',
  hoje: 'Vence hoje',
  parcial: 'Pago em parte',
  aberto: 'A vencer',
};

export interface Parcela {
  contratoId: Id;
  ref: Mes;
  numero: number;
  vencimento: ISODate;
  aluguel: Centavos;
  encargos: Centavos;
  avulsos: Lancamento[];
  avulsosTotal: Centavos;
  /** aluguel + encargos + avulsos */
  devido: Centavos;
  pagamentos: Pagamento[];
  /** tudo o que entrou, com multa e juros */
  recebido: Centavos;
  /** parte do devido que foi paga (recebido - multa - juros) */
  principalPago: Centavos;
  desconto: Centavos;
  multaPaga: Centavos;
  jurosPagos: Centavos;
  /** quanto ainda falta do devido */
  saldo: Centavos;
  status: StatusParcela;
  diasAtraso: number;
  /** vence depois do prazo do contrato (prazo indeterminado) */
  aposPrazo: boolean;
  ultimoPagamento?: ISODate;
}

export function montarParcela(db: Database, c: Contrato, numero: number, hoje: ISODate): Parcela {
  const ix = indice(db);
  const vencimento = vencimentoDaParcela(c, numero);
  const ref = mesChave(vencimento);
  const aluguel = aluguelVigente(c, ref);
  const encargos = encargosMensais(c, ref);
  const avulsos = (ix.lancamentos.get(c.id) ?? []).filter((l) => l.ref === ref);
  const avulsosTotal = avulsos.reduce((s, l) => s + l.valor, 0);
  const devido = Math.max(0, aluguel + encargos + avulsosTotal);
  const pagamentos = (ix.pagamentos.get(c.id) ?? []).filter((p) => p.ref === ref).sort((a, b) => a.data.localeCompare(b.data));
  let recebido = 0;
  let multaPaga = 0;
  let jurosPagos = 0;
  let desconto = 0;
  for (const p of pagamentos) {
    recebido += p.valor;
    multaPaga += p.multa;
    jurosPagos += p.juros;
    desconto += p.desconto;
  }
  const principalPago = recebido - multaPaga - jurosPagos;
  const saldo = Math.max(0, devido - principalPago - desconto);
  let status: StatusParcela;
  if (saldo === 0 && (pagamentos.length > 0 || devido === 0)) status = 'pago';
  else if (vencimento < hoje) status = 'atrasado';
  else if (vencimento === hoje) status = 'hoje';
  else if (principalPago > 0) status = 'parcial';
  else status = 'aberto';
  return {
    contratoId: c.id,
    ref,
    numero,
    vencimento,
    aluguel,
    encargos,
    avulsos,
    avulsosTotal,
    devido,
    pagamentos,
    recebido,
    principalPago,
    desconto,
    multaPaga,
    jurosPagos,
    saldo,
    status,
    diasAtraso: status === 'atrasado' ? diffDias(hoje, vencimento) : 0,
    aposPrazo: numero > c.prazoMeses,
    ultimoPagamento: pagamentos.at(-1)?.data,
  };
}

/**
 * Parcelas do contrato do 1º vencimento até `ate` (inclusive). Contrato encerrado para no mês do
 * encerramento. Parcela paga adiantada (depois de `ate`) também aparece.
 */
export function parcelasDoContrato(db: Database, c: Contrato, ate: ISODate, hoje: ISODate): Parcela[] {
  const limite = c.encerradoEm && fimMes(c.encerradoEm) < ate ? fimMes(c.encerradoEm) : ate;
  const pagas = new Set((indice(db).pagamentos.get(c.id) ?? []).map((p) => p.ref));
  const maiorPago = [...pagas].sort().at(-1) ?? '';
  const lista: Parcela[] = [];
  // meses acertados antes do sistema ficam de fora (a não ser que tenham pagamento lançado)
  const inicio = c.emDiaAte ? Math.max(1, numeroDaParcela(c, c.emDiaAte) + 1) : 1;
  for (let n = 1; n < inicio; n++) {
    const ref = mesChave(vencimentoDaParcela(c, n));
    if (pagas.has(ref)) lista.push(montarParcela(db, c, n, hoje));
  }
  for (let n = inicio; n < 1200; n++) {
    const venc = vencimentoDaParcela(c, n);
    const ref = mesChave(venc);
    if (venc > limite && ref > maiorPago) break;
    if (venc <= limite || pagas.has(ref)) lista.push(montarParcela(db, c, n, hoje));
  }
  return lista;
}

/** O mês foi acertado antes de usar o sistema (não cobra, não repassa). */
export const acertadoAntes = (c: Contrato, ref: Mes): boolean => !!c.emDiaAte && ref <= c.emDiaAte;

/** Parcela de um mês específico (ou undefined se o contrato não cobra naquele mês). */
export function parcelaDoMes(db: Database, c: Contrato, ref: Mes, hoje: ISODate): Parcela | undefined {
  const n = numeroDaParcela(c, ref);
  if (n < 1) return undefined;
  if (acertadoAntes(c, ref) || (c.encerradoEm && ref > mesChave(c.encerradoEm))) {
    const temPagamento = (indice(db).pagamentos.get(c.id) ?? []).some((p) => p.ref === ref);
    if (!temPagamento) return undefined;
  }
  return montarParcela(db, c, n, hoje);
}

/** Multa e juros sugeridos para pagar em `data` (multa uma vez, juros simples pro rata die). */
/**
 * Multa e juros sugeridos para pagar em `data` (multa uma vez, juros simples pro rata die).
 * Depois de um pagamento parcial em atraso: a multa já paga é descontada da multa sobre o que estava
 * em aberto no vencimento, e os juros contam só a partir do último pagamento que já levou juros.
 */
export function encargosDeAtraso(c: Contrato, p: Pick<Parcela, 'saldo' | 'vencimento'> & Partial<Pick<Parcela, 'pagamentos' | 'devido' | 'multaPaga'>>, data: ISODate) {
  const dias = Math.max(0, diffDias(data, p.vencimento));
  if (dias === 0 || p.saldo <= 0) return { dias: 0, multa: 0, juros: 0 };
  const pagamentos = p.pagamentos ?? [];
  const multaPaga = p.multaPaga ?? 0;
  let multa = aplicarPct(p.saldo, c.multaAtraso);
  if (multaPaga > 0 && p.devido != null) {
    const pagoAteVencer = pagamentos.filter((x) => x.data <= p.vencimento).reduce((s, x) => s + x.valor - x.multa - x.juros + x.desconto, 0);
    multa = Math.max(0, aplicarPct(Math.max(0, p.devido - pagoAteVencer), c.multaAtraso) - multaPaga);
  }
  const inicioJuros = pagamentos.filter((x) => x.juros > 0 && x.data > p.vencimento && x.data <= data).reduce((m, x) => (x.data > m ? x.data : m), p.vencimento);
  const diasJuros = Math.max(0, diffDias(data, inicioJuros));
  const juros = Math.round((p.saldo * c.jurosMes * diasJuros) / (10000 * 30));
  return { dias, multa, juros };
}

// ---------- reajuste ----------

export interface InfoReajuste {
  /** aniversário do contrato que pede o reajuste */
  aniversario: ISODate;
  /** mês (de vencimento) a partir do qual o valor novo vale */
  aPartirDe: Mes;
  feito: boolean;
  /** passou do aniversário sem registrar */
  atrasado: boolean;
  valorAtual: Centavos;
}

/** O reajuste mais recente que já deveria estar no radar (até 45 dias antes do aniversário). */
export function reajusteDaVez(c: Contrato, hoje: ISODate): InfoReajuste | null {
  if (c.indice === 'Sem reajuste') return null;
  const horizonte = addDias(hoje, 45);
  let escolhido: InfoReajuste | null = null;
  for (let k = 1; k < 100; k++) {
    const aniversario = addMeses(c.inicio, 12 * k);
    if (aniversario > horizonte) break;
    if (c.encerradoEm && aniversario > c.encerradoEm) break;
    const aPartirDe = mesChave(vencimentoDaParcela(c, 12 * k + 1));
    const feitoPorRegistro = c.reajustes.some((r) => r.aPartirDe >= addMesesChave(aPartirDe, -1));
    const feitoAntes = !!c.reajusteBase && c.reajusteBase >= addMesesChave(mesChave(aniversario), -1);
    const feito = feitoPorRegistro || feitoAntes;
    escolhido = { aniversario, aPartirDe, feito, atrasado: !feito && aniversario < hoje, valorAtual: aluguelVigente(c, aPartirDe) };
  }
  return escolhido;
}

export function proximoAniversario(c: Contrato, hoje: ISODate): ISODate {
  for (let k = 1; k < 100; k++) {
    const a = addMeses(c.inicio, 12 * k);
    if (a >= hoje) return a;
  }
  return addMeses(c.inicio, 12);
}

// ---------- repasse ao proprietário ----------

export function taxaDoContrato(db: Database, c: Contrato): Pct {
  if (db.empresa.imoveisProprios) return 0;
  if (c.taxaAdministracao != null) return c.taxaAdministracao;
  const im = imovel(db, c.imovelId);
  const dono = pessoa(db, im?.proprietarioId);
  return dono?.taxaAdministracao ?? db.empresa.taxaAdmPadrao;
}

export interface RepasseDaParcela {
  recebido: Centavos;
  /** encargos e cobranças avulsas passam direto, sem taxa */
  repasseDireto: Centavos;
  taxa: Centavos;
  taxaPct: Pct;
  aRepassar: Centavos;
  repassado: Centavos;
  pendente: Centavos;
  repasses: Repasse[];
}

/**
 * Regra (V1, a confirmar com o Reginaldo): a taxa de administração incide sobre o que entrou de
 * aluguel, multa e juros; condomínio, IPTU e cobranças avulsas positivas são repassados inteiros.
 */
export function repasseDaParcela(db: Database, c: Contrato, p: Parcela): RepasseDaParcela {
  const repasses = (indice(db).repasses.get(c.id) ?? []).filter((r) => r.ref === p.ref);
  // mês já repassado guarda a taxa da época (mudar a taxa depois não reabre o repasse)
  const taxaPct = repasses.find((r) => r.taxaPct != null)?.taxaPct ?? taxaDoContrato(db, c);
  const passaDireto = p.encargos + p.avulsos.filter((a) => a.valor > 0).reduce((s, a) => s + a.valor, 0);
  const repasseDireto = Math.min(p.recebido, passaDireto);
  const taxa = aplicarPct(p.recebido - repasseDireto, taxaPct);
  const aRepassar = p.recebido - taxa;
  const repassado = repasses.reduce((s, r) => s + r.valor, 0);
  return { recebido: p.recebido, repasseDireto, taxa, taxaPct, aRepassar, repassado, pendente: db.empresa.imoveisProprios ? 0 : Math.max(0, aRepassar - repassado), repasses };
}

/** Quem assina recibo e informe: o escritório ou, quando o dono aluga direto, o próprio dono. */
export function emissor(db: Database, dono?: Pessoa): Pick<Empresa, 'nome' | 'logo' | 'documento' | 'creci' | 'telefone' | 'email' | 'endereco' | 'cidade' | 'uf'> & { proprio: boolean } {
  const e = db.empresa;
  if (!e.imoveisProprios || !dono) return { ...e, proprio: false };
  const { cidade, uf, ...rua } = dono.endereco ?? {};
  return {
    proprio: true,
    nome: dono.nome,
    logo: e.logo,
    documento: dono.documento,
    telefone: dono.telefone ?? dono.whatsapp ?? e.telefone,
    email: dono.email ?? e.email,
    endereco: enderecoCompleto(rua) || undefined,
    cidade: cidade ?? e.cidade,
    uf: cidade ? uf : e.uf,
  };
}

/** Multa por saída antecipada, proporcional ao tempo que falta (art. 4º da Lei 8.245/91). */
export function multaProporcional(aluguel: Centavos, multaAlugueis: number, inicio: ISODate, fim: ISODate, saida: ISODate): Centavos {
  if (saida >= fim) return 0;
  const total = Math.max(1, diffDias(fim, inicio));
  const falta = Math.max(0, diffDias(fim, saida));
  return Math.round((aluguel * multaAlugueis * falta) / total);
}

// ---------- imóvel ----------

export type SituacaoImovel = 'alugado' | 'livre' | 'indisponivel';

export function contratoAtualDoImovel(db: Database, imovelId: Id, hoje: ISODate): Contrato | undefined {
  const lista = indice(db).contratosDoImovel.get(imovelId) ?? [];
  // o que já começou vem antes de um assinado para começar depois
  const ativos = lista.filter((c) => contratoAtivo(c, hoje)).sort((a, b) => b.inicio.localeCompare(a.inicio));
  return ativos.find((c) => c.inicio <= hoje) ?? ativos[0];
}

export function situacaoImovel(db: Database, im: Imovel, hoje: ISODate): SituacaoImovel {
  if (contratoAtualDoImovel(db, im.id, hoje)) return 'alugado';
  if (im.indisponivel) return 'indisponivel';
  return 'livre';
}

export const contratosDoImovel = (db: Database, imovelId: Id) =>
  [...(indice(db).contratosDoImovel.get(imovelId) ?? [])].sort((a, b) => b.inicio.localeCompare(a.inicio));

// ---------- endereço e nomes ----------

export function enderecoCurto(e?: { logradouro?: string; numero?: string; complemento?: string }): string {
  if (!e?.logradouro) return '';
  return [e.logradouro, e.numero].filter(Boolean).join(', ') + (e.complemento ? ` (${e.complemento})` : '');
}

export function enderecoCompleto(e?: { logradouro?: string; numero?: string; complemento?: string; bairro?: string; cidade?: string; uf?: string; cep?: string }): string {
  if (!e) return '';
  const rua = enderecoCurto(e);
  const cidade = [e.cidade, e.uf].filter(Boolean).join('/');
  return [rua, e.bairro, cidade, e.cep ? `CEP ${e.cep}` : ''].filter(Boolean).join(' - ');
}

export const primeiroNome = (p?: Pessoa): string => (p ? (p.tipo === 'PF' ? p.nome.trim().split(/\s+/)[0] : p.nome) : '');

// ---------- painel ----------

export interface LinhaDoMes {
  contrato: Contrato;
  parcela: Parcela;
  inquilino?: Pessoa;
  imovel?: Imovel;
}

/** Uma linha por contrato que cobra no mês `ref`. */
export function cobrancasDoMes(db: Database, ref: Mes, hoje: ISODate): LinhaDoMes[] {
  const linhas: LinhaDoMes[] = [];
  for (const c of db.contratos) {
    const parcela = parcelaDoMes(db, c, ref, hoje);
    if (!parcela) continue;
    linhas.push({ contrato: c, parcela, inquilino: pessoa(db, c.inquilinoId), imovel: imovel(db, c.imovelId) });
  }
  return linhas.sort((a, b) => a.parcela.vencimento.localeCompare(b.parcela.vencimento) || (a.inquilino?.nome ?? '').localeCompare(b.inquilino?.nome ?? ''));
}

/** Todas as parcelas em atraso até hoje, de todos os contratos (inclusive encerrados com dívida). */
export function parcelasEmAtraso(db: Database, hoje: ISODate): LinhaDoMes[] {
  const linhas: LinhaDoMes[] = [];
  for (const c of db.contratos) {
    for (const parcela of parcelasDoContrato(db, c, hoje, hoje)) {
      if (parcela.status === 'atrasado') linhas.push({ contrato: c, parcela, inquilino: pessoa(db, c.inquilinoId), imovel: imovel(db, c.imovelId) });
    }
  }
  return linhas.sort((a, b) => a.parcela.vencimento.localeCompare(b.parcela.vencimento));
}

export interface ResumoMes {
  previsto: Centavos;
  recebido: Centavos;
  aReceber: Centavos;
  pagos: number;
  total: number;
  atrasoValor: Centavos;
  atrasoInquilinos: number;
  aRepassar: Centavos;
}

export function resumoDoMes(db: Database, ref: Mes, hoje: ISODate): ResumoMes {
  const linhas = cobrancasDoMes(db, ref, hoje);
  const atrasadas = parcelasEmAtraso(db, hoje);
  let aRepassar = 0;
  for (const c of db.contratos) {
    for (const p of parcelasDoContrato(db, c, fimMes(hoje), hoje)) {
      if (p.recebido > 0) aRepassar += repasseDaParcela(db, c, p).pendente;
    }
  }
  return {
    previsto: linhas.reduce((s, l) => s + l.parcela.devido, 0),
    recebido: linhas.reduce((s, l) => s + l.parcela.recebido, 0),
    aReceber: linhas.reduce((s, l) => s + l.parcela.saldo, 0),
    pagos: linhas.filter((l) => l.parcela.status === 'pago').length,
    total: linhas.length,
    atrasoValor: atrasadas.reduce((s, l) => s + l.parcela.saldo, 0),
    atrasoInquilinos: new Set(atrasadas.map((l) => l.contrato.inquilinoId)).size,
    aRepassar,
  };
}

// ---------- alertas ----------

export type NivelAlerta = 'critico' | 'atencao' | 'aviso';

export interface Alerta {
  id: string;
  nivel: NivelAlerta;
  tipo: 'atraso' | 'vence-hoje' | 'vence-logo' | 'contrato-fim' | 'prazo-vencido' | 'reajuste' | 'garantia' | 'seguro' | 'digitalizar' | 'repasse';
  titulo: string;
  detalhe: string;
  data?: ISODate;
  contratoId?: Id;
  ref?: Mes;
  link: string;
}

const ORDEM_NIVEL: Record<NivelAlerta, number> = { critico: 0, atencao: 1, aviso: 2 };

export function alertas(db: Database, hoje: ISODate): Alerta[] {
  const lista: Alerta[] = [];
  const { avisoContratoDias, avisoAluguelDias } = db.empresa;
  const comContrato = new Set(db.documentos.filter((d) => d.categoria === 'contrato' && d.contratoId).map((d) => d.contratoId));
  const repassePorDono = new Map<Id, { valor: Centavos; n: number }>();

  for (const c of db.contratos) {
    const inq = pessoa(db, c.inquilinoId);
    const im = imovel(db, c.imovelId);
    const quem = inq?.nome ?? 'Inquilino sem cadastro';
    const onde = im?.apelido ?? 'imóvel';
    const link = `/contratos/${c.id}`;
    const ativo = contratoAtivo(c, hoje);

    // aluguel: atrasos (inclusive de contrato encerrado), hoje e próximos dias
    for (const p of parcelasDoContrato(db, c, addDias(hoje, avisoAluguelDias), hoje)) {
      const mes = p.ref;
      if (p.status === 'atrasado') {
        lista.push({
          id: `atraso:${c.id}:${mes}`,
          nivel: 'critico',
          tipo: 'atraso',
          titulo: `${quem}: aluguel atrasado ${p.diasAtraso === 1 ? 'há 1 dia' : `há ${p.diasAtraso} dias`}`,
          detalhe: onde,
          data: p.vencimento,
          contratoId: c.id,
          ref: mes,
          link,
        });
      } else if (p.status === 'hoje') {
        lista.push({ id: `hoje:${c.id}:${mes}`, nivel: 'atencao', tipo: 'vence-hoje', titulo: `${quem}: aluguel vence hoje`, detalhe: onde, data: p.vencimento, contratoId: c.id, ref: mes, link });
      } else if ((p.status === 'aberto' || p.status === 'parcial') && p.vencimento > hoje) {
        const d = diffDias(p.vencimento, hoje);
        lista.push({
          id: `logo:${c.id}:${mes}`,
          nivel: 'aviso',
          tipo: 'vence-logo',
          titulo: `${quem}: aluguel vence ${d === 1 ? 'amanhã' : `em ${d} dias`}`,
          detalhe: onde,
          data: p.vencimento,
          contratoId: c.id,
          ref: mes,
          link,
        });
      }
      if (p.recebido > 0) {
        const r = repasseDaParcela(db, c, p);
        if (r.pendente > 0 && im?.proprietarioId) {
          const atual = repassePorDono.get(im.proprietarioId) ?? { valor: 0, n: 0 };
          repassePorDono.set(im.proprietarioId, { valor: atual.valor + r.pendente, n: atual.n + 1 });
        }
      }
    }

    if (!ativo) continue;

    const dias = diffDias(c.fim, hoje);
    if (c.fim < hoje) {
      lista.push({
        id: `prazo:${c.id}`,
        nivel: 'aviso',
        tipo: 'prazo-vencido',
        titulo: `Contrato de ${quem} passou do prazo`,
        detalhe: `Terminou em ${c.fim.split('-').reverse().join('/')} e segue por prazo indeterminado. Renove ou combine a saída.`,
        data: c.fim,
        contratoId: c.id,
        link,
      });
    } else if (dias <= avisoContratoDias) {
      lista.push({
        id: `fim:${c.id}`,
        nivel: dias <= 30 ? 'critico' : 'atencao',
        tipo: 'contrato-fim',
        titulo: `Contrato de ${quem} termina ${dias === 0 ? 'hoje' : dias === 1 ? 'amanhã' : `em ${dias} dias`}`,
        detalhe: `${onde}. Converse sobre renovação ou saída.`,
        data: c.fim,
        contratoId: c.id,
        link,
      });
    }

    const rj = reajusteDaVez(c, hoje);
    if (rj && !rj.feito) {
      lista.push({
        id: `reajuste:${c.id}:${rj.aPartirDe}`,
        nivel: 'atencao',
        tipo: 'reajuste',
        titulo: `Reajuste do aluguel de ${quem}`,
        detalhe: `${c.indice}, aniversário em ${rj.aniversario.split('-').reverse().join('/')}. ${rj.atrasado ? 'Já passou da data.' : 'Calcule e avise o inquilino.'}`,
        data: rj.aniversario,
        contratoId: c.id,
        link,
      });
    }

    if (c.garantiaVence && diffDias(c.garantiaVence, hoje) <= 30) {
      lista.push({
        id: `garantia:${c.id}`,
        nivel: 'atencao',
        tipo: 'garantia',
        titulo: `Garantia do contrato de ${quem} ${c.garantiaVence < hoje ? 'venceu' : 'vence logo'}`,
        detalhe: `${c.garantiaDetalhe ?? 'Garantia'}: validade ${c.garantiaVence.split('-').reverse().join('/')}.`,
        data: c.garantiaVence,
        contratoId: c.id,
        link,
      });
    }
    if (c.seguroIncendioVence && diffDias(c.seguroIncendioVence, hoje) <= 30) {
      lista.push({
        id: `seguro:${c.id}`,
        nivel: 'aviso',
        tipo: 'seguro',
        titulo: `Seguro incêndio de ${onde} ${c.seguroIncendioVence < hoje ? 'venceu' : 'vence logo'}`,
        detalhe: `Validade ${c.seguroIncendioVence.split('-').reverse().join('/')}.`,
        data: c.seguroIncendioVence,
        contratoId: c.id,
        link,
      });
    }
    if (!comContrato.has(c.id)) {
      lista.push({
        id: `digitalizar:${c.id}`,
        nivel: 'aviso',
        tipo: 'digitalizar',
        titulo: `Falta digitalizar o contrato de ${quem}`,
        detalhe: 'Fotografe ou escaneie o contrato assinado e guarde na pasta.',
        contratoId: c.id,
        link: `${link}#documentos`,
      });
    }
  }

  for (const [donoId, r] of repassePorDono) {
    const dono = pessoa(db, donoId);
    lista.push({
      id: `repasse:${donoId}`,
      nivel: 'aviso',
      tipo: 'repasse',
      titulo: `Repassar para ${dono?.nome ?? 'proprietário'}`,
      detalhe: `${r.n === 1 ? '1 aluguel recebido' : `${r.n} aluguéis recebidos`} ainda sem repasse.`,
      link: '/repasses',
    });
  }

  return lista.sort((a, b) => ORDEM_NIVEL[a.nivel] - ORDEM_NIVEL[b.nivel] || (a.data ?? '9999').localeCompare(b.data ?? '9999'));
}

/** Ordem de leitura do mês: atrasados primeiro, depois hoje, a vencer e pagos. */
export const ORDEM_STATUS: Record<StatusParcela, number> = { atrasado: 0, hoje: 1, parcial: 2, aberto: 3, pago: 4 };

export function codigoSugerido(lista: { codigo?: string }[], prefixo: string): string {
  let maior = 0;
  for (const x of lista) {
    const m = x.codigo?.match(new RegExp(`^${prefixo}-?(\\d+)$`, 'i'));
    if (m) maior = Math.max(maior, Number(m[1]));
  }
  return `${prefixo}-${String(maior + 1).padStart(3, '0')}`;
}
