import { afterEach, describe, expect, it, vi } from 'vitest';
import { acumulado12Meses, urlDoIndice } from './indices';

/** Resposta do SGS: variação mensal, data dd/mm/aaaa. */
function respostaSgs(meses: [string, number][]) {
  return meses.map(([m, v]) => ({ data: `01/${m.slice(5, 7)}/${m.slice(0, 4)}`, valor: String(v) }));
}

function mesesAte(ate: string, n: number, valor: number): [string, number][] {
  const r: [string, number][] = [];
  let [a, m] = ate.split('-').map(Number);
  for (let i = 0; i < n; i++) {
    r.unshift([`${a}-${String(m).padStart(2, '0')}`, valor]);
    m--;
    if (m === 0) {
      m = 12;
      a--;
    }
  }
  return r;
}

afterEach(() => vi.unstubAllGlobals());

describe('índice do Banco Central', () => {
  it('pede por período (o SGS recusa mais de 20 valores em /ultimos)', () => {
    const url = urlDoIndice(189, '2027-03');
    expect(url).toContain('bcdata.sgs.189/dados?');
    expect(url).toContain('dataInicial=01/09/2025');
    expect(url).toContain('dataFinal=01/03/2027');
    expect(url).not.toContain('ultimos');
  });

  it('acumula 12 meses até o mês anterior ao aniversário', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify(respostaSgs(mesesAte('2026-11', 18, 1)))));
    vi.stubGlobal('fetch', fetch);
    const r = await acumulado12Meses('IGP-M', '2026-12');
    expect(r).toMatchObject({ de: '2025-12', ate: '2026-11', meses: 12, percentual: 1268 }); // 1,01^12 - 1 = 12,68%
  });

  it('mês ainda não divulgado: usa o último que saiu', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(respostaSgs(mesesAte('2026-10', 18, 0.5))))));
    const r = await acumulado12Meses('IPCA', '2026-12');
    expect(r.ate).toBe('2026-10');
    expect(r.meses).toBe(12);
  });

  it('erro do Banco Central vira mensagem para digitar à mão', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"erro":{}}', { status: 400 })));
    await expect(acumulado12Meses('IGP-M', '2026-12')).rejects.toThrow(/Digite o percentual/);
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(acumulado12Meses('IGP-M', '2026-12')).rejects.toThrow(/Sem conexão/);
    await expect(acumulado12Meses('IGP-DI', '2026-12')).rejects.toThrow(/não tem consulta automática/);
  });
});
