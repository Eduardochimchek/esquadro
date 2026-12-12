// Índices de reajuste direto do Banco Central (SGS, dados abertos, CORS liberado).
// IGP-M = série 189, IPCA = 433, INPC = 188: variação mensal em %. O reajuste anual usa o
// acumulado dos 12 meses anteriores ao aniversário do contrato (o último mês divulgado conta).

import { addMesesChave, mesLongo } from '../lib/dates';
import type { Mes } from '../data/types';

const SERIES: Record<string, number> = { 'IGP-M': 189, IPCA: 433, INPC: 188 };

export const indiceDisponivel = (indice: string): boolean => indice in SERIES;

export interface Acumulado {
  /** em centésimos de ponto: 4,52% = 452 */
  percentual: number;
  de: Mes;
  ate: Mes;
  meses: number;
  texto: string;
}

/**
 * Consulta por período: 18 meses antes do aniversário até ele. O SGS recusa (erro 400) pedir
 * mais de 20 valores com /ultimos/N, e o período também serve para aniversário antigo.
 */
export function urlDoIndice(serie: number, aniversario: Mes): string {
  const br = (m: Mes) => `01/${m.slice(5, 7)}/${m.slice(0, 4)}`;
  return `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${serie}/dados?formato=json&dataInicial=${br(addMesesChave(aniversario, -18))}&dataFinal=${br(aniversario)}`;
}

/** Acumulado em 12 meses até o mês anterior a `aniversario` (ou o último divulgado antes dele). */
export async function acumulado12Meses(indice: string, aniversario: Mes, signal?: AbortSignal): Promise<Acumulado> {
  const serie = SERIES[indice];
  if (!serie) throw new Error(`O ${indice} não tem consulta automática. Digite o percentual.`);
  let r: Response;
  try {
    r = await fetch(urlDoIndice(serie, aniversario), { signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new Error('Sem conexão com o Banco Central. Digite o percentual do índice.');
  }
  if (!r.ok) throw new Error('O Banco Central não respondeu agora. Digite o percentual do índice.');
  const dados = (await r.json()) as { data: string; valor: string }[];
  const porMes = new Map<Mes, number>();
  for (const d of dados) {
    const [, mes, ano] = d.data.split('/');
    porMes.set(`${ano}-${mes}`, Number(d.valor));
  }
  // último mês fechado antes do aniversário que já foi divulgado
  let ate = addMesesChave(aniversario, -1);
  for (let i = 0; i < 6 && !porMes.has(ate); i++) ate = addMesesChave(ate, -1);
  if (!porMes.has(ate)) throw new Error('O índice ainda não foi divulgado para esse período.');
  let fator = 1;
  let meses = 0;
  for (let i = 0; i < 12; i++) {
    const m = addMesesChave(ate, -i);
    const v = porMes.get(m);
    if (v == null) break;
    fator *= 1 + v / 100;
    meses++;
  }
  if (meses < 12) throw new Error('Faltam meses do índice para fechar 12. Digite o percentual.');
  const de = addMesesChave(ate, -11);
  const percentual = Math.round((fator - 1) * 10000);
  return { percentual, de, ate, meses, texto: `${indice} de ${mesLongo(de)} a ${mesLongo(ate)}` };
}
