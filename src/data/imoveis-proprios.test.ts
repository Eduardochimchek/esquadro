// Dono que aluga direto, sem imobiliária: sem taxa, sem repasse, recibo no nome dele.
import { describe, expect, it } from 'vitest';
import { bancoDeExemplo } from './exemplo';
import { informeDoProprietario } from './informe';
import { alertas, emissor, repasseDaParcela, parcelasDoContrato, resumoDoMes, taxaDoContrato } from './selectors';
import { normalizar } from './store';
import type { Database } from './types';

const HOJE = '2026-12-15';
const imobiliaria = normalizar(bancoDeExemplo(HOJE));
const ligar = (db: Database): Database => ({ ...db, empresa: { ...db.empresa, imoveisProprios: true } });
const proprio = ligar(imobiliaria);

describe('imóveis próprios', () => {
  it('a repassar e o aviso somem; o recebido e o atraso não mudam', () => {
    const antes = resumoDoMes(imobiliaria, '2026-12', HOJE);
    const depois = resumoDoMes(proprio, '2026-12', HOJE);
    expect(antes.aRepassar).toBeGreaterThan(0);
    expect(depois).toEqual({ ...antes, aRepassar: 0 });
    expect(alertas(imobiliaria, HOJE).some((a) => a.tipo === 'repasse')).toBe(true);
    expect(alertas(proprio, HOJE)).toEqual(alertas(imobiliaria, HOJE).filter((a) => a.tipo !== 'repasse'));
  });

  it('sem taxa, mesmo com taxa no dono ou no contrato', () => {
    const db: Database = { ...proprio, repasses: [], contratos: proprio.contratos.map((c) => ({ ...c, taxaAdministracao: 800 })) };
    for (const c of db.contratos) {
      expect(taxaDoContrato(db, c)).toBe(0);
      for (const p of parcelasDoContrato(db, c, HOJE, HOJE)) expect(repasseDaParcela(db, c, p).taxa).toBe(0);
    }
    for (const dono of db.pessoas.filter((p) => p.papeis.includes('proprietario'))) expect(informeDoProprietario(db, dono.id, 2026, HOJE).total.taxa).toBe(0);
  });

  it('mês repassado antes de ligar mantém a taxa da época', () => {
    const r = imobiliaria.repasses[0];
    const c = imobiliaria.contratos.find((x) => x.id === r.contratoId)!;
    const taxa = (db: Database) => repasseDaParcela(db, c, parcelasDoContrato(db, c, HOJE, HOJE).find((p) => p.ref === r.ref)!).taxa;
    expect(taxa(proprio)).toBe(taxa(imobiliaria));
    expect(taxa(proprio)).toBeGreaterThan(0);
  });

  it('quem assina é o dono do imóvel; na imobiliária, o escritório', () => {
    const dono = imobiliaria.pessoas.find((p) => p.papeis.includes('proprietario'))!;
    expect(emissor(proprio, dono)).toMatchObject({ proprio: true, nome: dono.nome, documento: dono.documento });
    expect(emissor(proprio, dono).creci).toBeUndefined();
    expect(emissor(imobiliaria, dono)).toMatchObject({ proprio: false, nome: imobiliaria.empresa.nome });
    expect(emissor(proprio, undefined).nome).toBe(imobiliaria.empresa.nome);
  });
});
