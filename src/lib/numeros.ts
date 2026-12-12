// Entrada de números em campos de formulário (padrão brasileiro) e volta para exibição no campo.

import type { Centavos } from './format';

/** "10" -> 1000; "0,5" -> 50; "4,52%" -> 452; vazio -> undefined */
export function parsePct(entrada: string | number | null | undefined): number | undefined {
  if (entrada == null) return undefined;
  if (typeof entrada === 'number') return Number.isFinite(entrada) ? Math.round(entrada * 100) : undefined;
  const s = entrada.replace('%', '').replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  if (!s) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : undefined;
}

/** 1000 -> "10"; 452 -> "4,52" */
export const pctParaCampo = (pct?: number): string =>
  pct == null ? '' : (pct / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2, useGrouping: false });

/** 123456 -> "1.234,56" */
export const centavosParaCampo = (c?: Centavos): string =>
  c == null ? '' : (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function parseInteiro(entrada: string | number | null | undefined): number | undefined {
  if (entrada == null || entrada === '') return undefined;
  const n = typeof entrada === 'number' ? entrada : Number(String(entrada).replace(/\D/g, ''));
  return Number.isFinite(n) && String(entrada).trim() !== '' ? Math.round(n) : undefined;
}

export function parseDecimal(entrada: string | number | null | undefined): number | undefined {
  if (entrada == null || entrada === '') return undefined;
  if (typeof entrada === 'number') return entrada;
  const s = entrada.replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}
