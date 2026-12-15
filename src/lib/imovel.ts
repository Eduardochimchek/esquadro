// O que o nome curto do imóvel já diz: o tipo ("KITINETE - 001" é kitnet) e o número da unidade (001).
// Vários imóveis no mesmo endereço (kitnets e salas no mesmo número) só se distinguem por esse número.

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Começo do nome e o tipo correspondente (os tipos são os da lista `tipoImovel` do modelo da planilha). */
const TIPO_PELO_NOME: [RegExp, string][] = [
  [/^(kitnets?|kitinetes?|quitinetes?|quitnets?|kit)\b/, 'Kitnet'],
  [/^(apartamento|apto|ap)\b/, 'Apartamento'],
  [/^(sala|conjunto comercial)\b/, 'Sala comercial'],
  [/^loja\b/, 'Loja'],
  [/^(galpao|deposito|barracao)\b/, 'Galpão ou depósito'],
  [/^predio\b/, 'Prédio'],
  [/^(terreno|lote)\b/, 'Terreno'],
  [/^(sitio|chacara)\b/, 'Sítio ou chácara'],
  [/^(box|garagem|vaga)\b/, 'Box ou garagem'],
  [/^(casa|sobrado)\b/, 'Casa'],
];

// "PADARIA - SALA 001": quem usa o imóvel vem antes, o imóvel vem depois do traço
const partes = (nome: string | undefined) => semAcento(nome ?? '').split(/\s+-\s+/);

/** O que a primeira parte do nome que diz alguma coisa diz. */
function primeira<T>(nome: string | undefined, achar: (parte: string) => T | undefined): T | undefined {
  for (const p of [semAcento(nome ?? ''), ...partes(nome)]) {
    const r = achar(p);
    if (r) return r;
  }
  return undefined;
}

export function tipoPeloNome(nome: string | undefined): string | undefined {
  return primeira(nome, (n) => TIPO_PELO_NOME.find(([re]) => re.test(n))?.[1]);
}

// o número tem de vir logo depois da palavra: "Sala 302" sim, "Casa da Rua 7" e "Casa 12 de Outubro" não
const UNIDADE =
  /^(?:kitnet|kitinete|quitinete|quitnet|kit|apartamento|apto|ap|sala(?: (?:comercial|coml?\.?))?|loja|box|garagem|vaga|casa)[\s.:-]*(?:n[º°o.]*\s*)?(\d+[a-z]?)\b(?!\s+de\b)/;

/** Número da unidade escrito no nome curto, como foi digitado ("001", "302", "2B"). */
export function unidadePeloNome(nome: string | undefined): string | undefined {
  return primeira(nome, (n) => UNIDADE.exec(n)?.[1].toUpperCase());
}

const SO_UNIDADE = /^(?:(?:kitnet|kitinete|quitinete|quitnet|kit|apartamento|apto|ap|sala(?: (?:comercial|coml?\.?))?|loja|box|garagem|vaga|casa)[\s.:]*)?(?:n[º°o.]*\s*)?(?:\d+[a-z]?)?$/;

/**
 * O que o nome curto tem além do tipo e do número, que a etiqueta já mostra:
 * "PADARIA - SALA COML 001" é "PADARIA"; "KITINETE - 007" não tem nada além.
 */
export function nomeAlemDaUnidade(nome: string | undefined): string | undefined {
  const resto = (nome ?? '')
    .split(/\s+-\s+|\s*,\s*/)
    .map((p) => p.trim())
    .filter((p) => p && !SO_UNIDADE.test(semAcento(p)));
  return resto.join(', ') || undefined;
}
