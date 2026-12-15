// Modelo de domínio do Esquadro (administração de aluguéis).
// Regras: dinheiro em centavos (inteiro); datas de negócio 'YYYY-MM-DD'; mês de referência 'YYYY-MM';
// percentual em centésimos de ponto (10% = 1000; 0,5% = 50). Status e parcelas são DERIVADOS
// (selectors.ts): só gravamos fatos (contrato, pagamento, reajuste, repasse, documento).

import type { ISODate } from '../lib/dates';
import type { Centavos } from '../lib/format';

export type Id = string;
/** Percentual em centésimos de ponto: 10% = 1000, 1% = 100, 0,5% = 50. */
export type Pct = number;
/** Mês de referência 'YYYY-MM' (o mês em que a parcela vence). */
export type Mes = string;

export interface Endereco {
  cep?: string;
  logradouro?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  cidade?: string;
  uf?: string;
}

export type Papel = 'proprietario' | 'inquilino' | 'fiador';
export type TipoPessoa = 'PF' | 'PJ';

export interface DadosBancarios {
  banco?: string;
  agencia?: string;
  conta?: string;
  tipoConta?: string;
  pix?: string;
}

export interface Pessoa {
  id: Id;
  /** código da planilha (PRO-001, INQ-001, FIA-001); liga as abas e evita duplicar ao reimportar */
  codigo?: string;
  papeis: Papel[];
  tipo: TipoPessoa;
  nome: string;
  /** CPF ou CNPJ normalizado (CNPJ pode ser alfanumérico) */
  documento?: string;
  rg?: string;
  orgaoEmissor?: string;
  nascimento?: ISODate;
  estadoCivil?: string;
  profissao?: string;
  nacionalidade?: string;
  /** PJ: sócio ou representante que assina */
  representante?: string;
  telefone?: string;
  whatsapp?: string;
  email?: string;
  endereco?: Endereco;
  renda?: Centavos;
  empregador?: string;
  conjugeNome?: string;
  conjugeCpf?: string;
  emergenciaNome?: string;
  emergenciaTelefone?: string;
  /** fiador: imóvel dado em garantia (matrícula, cartório) */
  imovelGarantia?: string;
  /** proprietário: para onde vai o repasse */
  banco?: DadosBancarios;
  /** proprietário: taxa de administração padrão dos imóveis dele */
  taxaAdministracao?: Pct;
  obs?: string;
  criadoEm: string;
  atualizadoEm?: string;
}

export type Finalidade = 'residencial' | 'comercial' | 'temporada';

export interface Imovel {
  id: Id;
  codigo?: string;
  proprietarioId?: Id;
  /** nome curto: "Casa da Rua das Acácias", "Sala 302 do Ed. Centro" */
  apelido: string;
  tipo: string;
  finalidade: Finalidade;
  endereco: Endereco;
  areaM2?: number;
  quartos?: number;
  banheiros?: number;
  vagas?: number;
  matricula?: string;
  inscricaoIptu?: string;
  codigoAgua?: string;
  codigoLuz?: string;
  aluguelPedido?: Centavos;
  condominio?: Centavos;
  iptuAnual?: Centavos;
  /** fora do mercado: reforma, uso do dono */
  indisponivel?: string;
  descricao?: string;
  /** ids de Documento (categoria 'foto'), na ordem; o primeiro é a capa */
  fotos: Id[];
  obs?: string;
  criadoEm: string;
  atualizadoEm?: string;
}

export const INDICES = ['IGP-M', 'IPCA', 'INPC', 'IVAR', 'Outro', 'Sem reajuste'] as const;
export type Indice = (typeof INDICES)[number];

export type Garantia = 'fiador' | 'caucao' | 'seguro-fianca' | 'titulo' | 'fianca-bancaria' | 'nenhuma';

export interface Encargo {
  id: Id;
  descricao: string;
  valor: Centavos;
  /** vale a partir deste mês (mudança feita com aluguéis já pagos; os meses antes ficam como eram) */
  aPartirDe?: Mes;
  /** valeu até este mês (foi trocado ou tirado) */
  ate?: Mes;
}

export interface Reajuste {
  id: Id;
  /** primeiro mês (de vencimento) com o valor novo */
  aPartirDe: Mes;
  valorAnterior: Centavos;
  valorNovo: Centavos;
  indice: string;
  /** percentual aplicado, em centésimos de ponto (4,52% = 452); pode ser negativo */
  percentual: Pct;
  registradoEm: string;
}

export interface Contrato {
  id: Id;
  codigo?: string;
  imovelId: Id;
  inquilinoId: Id;
  fiadorIds: Id[];
  finalidade: Finalidade;
  inicio: ISODate;
  prazoMeses: number;
  /** último dia do prazo (início + prazo - 1 dia, ou o que o contrato disser) */
  fim: ISODate;
  /** aluguel no início do contrato; os reajustes registram os valores seguintes */
  aluguel: Centavos;
  diaVencimento: number;
  primeiroVencimento: ISODate;
  indice: Indice;
  /** último reajuste feito antes de o contrato entrar no sistema ('YYYY-MM'): alertas contam a partir dele */
  reajusteBase?: Mes;
  /**
   * Aluguéis acertados antes de usar o sistema, até este mês ('YYYY-MM') inclusive: não entram como
   * atraso, cobrança nem repasse. Sem ele, todo mês desde o 1º vencimento conta (contrato antigo
   * cadastrado sem o histórico de pagamentos apareceria com meses e meses de atraso).
   */
  emDiaAte?: Mes;
  garantia: Garantia;
  garantiaValor?: Centavos;
  garantiaDetalhe?: string;
  garantiaVence?: ISODate;
  seguroIncendioVence?: ISODate;
  multaAtraso: Pct;
  jurosMes: Pct;
  /** multa por saída antes do prazo, em número de aluguéis (proporcional ao tempo que falta, art. 4º da Lei 8.245) */
  multaRescisoria: number;
  /** sobrepõe a taxa do proprietário */
  taxaAdministracao?: Pct;
  /** cobrados todo mês junto com o aluguel e repassados sem taxa (condomínio, IPTU) */
  encargos: Encargo[];
  reajustes: Reajuste[];
  encerradoEm?: ISODate;
  motivoEncerramento?: string;
  obs?: string;
  criadoEm: string;
  atualizadoEm?: string;
}

export const FORMAS_PAGAMENTO = ['PIX', 'Boleto', 'Transferência', 'Depósito', 'Dinheiro', 'Cheque'] as const;

export interface Pagamento {
  id: Id;
  contratoId: Id;
  ref: Mes;
  data: ISODate;
  /** total que entrou (inclui multa e juros) */
  valor: Centavos;
  multa: Centavos;
  juros: Centavos;
  desconto: Centavos;
  forma: string;
  obs?: string;
  criadoEm: string;
}

/** Cobrança ou abatimento só daquele mês (IPTU atrasado, conserto descontado). */
export interface Lancamento {
  id: Id;
  contratoId: Id;
  ref: Mes;
  descricao: string;
  /** positivo cobra do inquilino; negativo abate */
  valor: Centavos;
  criadoEm: string;
}

export interface Repasse {
  id: Id;
  contratoId: Id;
  ref: Mes;
  data: ISODate;
  valor: Centavos;
  /** taxa de administração usada no repasse: mudar a taxa depois não reabre o mês já repassado */
  taxaPct?: Pct;
  obs?: string;
  criadoEm: string;
}

export const CATEGORIAS_DOCUMENTO = {
  contrato: 'Contrato assinado',
  aditivo: 'Aditivo ou renovação',
  vistoria: 'Vistoria',
  identidade: 'Documento de identidade',
  renda: 'Comprovante de renda',
  residencia: 'Comprovante de residência',
  garantia: 'Garantia (seguro, caução, fiança)',
  recibo: 'Recibo ou comprovante',
  matricula: 'Matrícula do imóvel',
  iptu: 'IPTU, água, luz',
  notificacao: 'Notificação ou acordo',
  foto: 'Foto do imóvel',
  outro: 'Outro',
} as const;
export type CategoriaDocumento = keyof typeof CATEGORIAS_DOCUMENTO;

export interface Documento {
  id: Id;
  nome: string;
  categoria: CategoriaDocumento;
  mime: string;
  tamanho: number;
  pessoaId?: Id;
  contratoId?: Id;
  imovelId?: Id;
  validade?: ISODate;
  obs?: string;
  criadoEm: string;
}

export interface Empresa {
  nome: string;
  documento?: string;
  creci?: string;
  telefone?: string;
  email?: string;
  endereco?: string;
  cidade?: string;
  uf?: string;
  /** logo reduzida (data URL PNG/JPEG, até ~200 KB) */
  logo?: string;
  pixChave?: string;
  /**
   * Quem usa o sistema é o dono dos imóveis e aluga direto, sem imobiliária: não há taxa nem repasse,
   * e recibo e informe saem no nome do dono.
   */
  imoveisProprios?: boolean;
  /** padrões dos contratos novos */
  multaPadrao: Pct;
  jurosPadrao: Pct;
  taxaAdmPadrao: Pct;
  /** avisar o fim do contrato com quantos dias de antecedência */
  avisoContratoDias: number;
  /** avisar o vencimento do aluguel com quantos dias de antecedência */
  avisoAluguelDias: number;
}

export interface Atividade {
  id: Id;
  quando: string;
  texto: string;
  tipo: 'pagamento' | 'contrato' | 'cadastro' | 'documento' | 'repasse' | 'sistema';
  link?: string;
}

export interface Database {
  versao: number;
  /** base de exemplo (pode ser apagada de uma vez) */
  exemplo?: boolean;
  /** passou pela tela de boas-vindas */
  configurado?: boolean;
  empresa: Empresa;
  pessoas: Pessoa[];
  imoveis: Imovel[];
  contratos: Contrato[];
  pagamentos: Pagamento[];
  lancamentos: Lancamento[];
  repasses: Repasse[];
  documentos: Documento[];
  atividades: Atividade[];
}
