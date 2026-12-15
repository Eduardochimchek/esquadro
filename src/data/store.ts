// Armazenamento local-first: o cadastro vive em memória e é salvo no localStorage deste navegador.
// Arquivos (contratos digitalizados, fotos) ficam no IndexedDB (arquivos.ts), que aguenta muito mais.
// Toda escrita passa por `atualizar()` (via actions.ts), que avisa os componentes.

import { useSyncExternalStore } from 'react';
import type { Database, Empresa } from './types';

export const VERSAO_BANCO = 2;
const CHAVE = 'esquadro:db';

export const EMPRESA_PADRAO: Empresa = {
  nome: '',
  multaPadrao: 1000,
  jurosPadrao: 100,
  taxaAdmPadrao: 1000,
  avisoContratoDias: 90,
  avisoAluguelDias: 5,
};

export function bancoVazio(): Database {
  return {
    versao: VERSAO_BANCO,
    empresa: { ...EMPRESA_PADRAO },
    pessoas: [],
    imoveis: [],
    contratos: [],
    pagamentos: [],
    lancamentos: [],
    repasses: [],
    documentos: [],
    atividades: [],
  };
}

type Ouvinte = () => void;
const ouvintes = new Set<Ouvinte>();
let estado: Database | null = null;
let erroPersistencia: string | null = null;

/**
 * Versão 2: repasse guarda a taxa de administração usada. Os de antes ganham a taxa em vigor na
 * migração (contrato, senão proprietário, senão padrão do escritório), para mudar a taxa depois não
 * reabrir mês já repassado.
 */
function congelarTaxas(db: Partial<Database>) {
  const repasses = db.repasses ?? [];
  if (!repasses.some((r) => r.taxaPct == null)) return repasses;
  const padrao = db.empresa?.taxaAdmPadrao ?? EMPRESA_PADRAO.taxaAdmPadrao;
  return repasses.map((r) => {
    if (r.taxaPct != null) return r;
    const c = db.contratos?.find((x) => x.id === r.contratoId);
    const dono = db.pessoas?.find((p) => p.id === db.imoveis?.find((i) => i.id === c?.imovelId)?.proprietarioId);
    return { ...r, taxaPct: c?.taxaAdministracao ?? dono?.taxaAdministracao ?? padrao };
  });
}

/** Completa campos que versões futuras acrescentarem, sem perder nada. */
export function normalizar(db: Partial<Database>): Database {
  const base = bancoVazio();
  return {
    ...base,
    ...db,
    versao: VERSAO_BANCO,
    empresa: { ...base.empresa, ...(db.empresa ?? {}) },
    pessoas: db.pessoas ?? [],
    imoveis: (db.imoveis ?? []).map((i) => ({ ...i, fotos: i.fotos ?? [] })),
    contratos: (db.contratos ?? []).map((c) => ({ ...c, fiadorIds: c.fiadorIds ?? [], encargos: c.encargos ?? [], reajustes: c.reajustes ?? [] })),
    pagamentos: db.pagamentos ?? [],
    lancamentos: db.lancamentos ?? [],
    repasses: congelarTaxas(db),
    documentos: db.documentos ?? [],
    atividades: db.atividades ?? [],
  };
}

function carregar(): Database {
  try {
    const bruto = typeof localStorage !== 'undefined' ? localStorage.getItem(CHAVE) : null;
    if (bruto) {
      const db = JSON.parse(bruto) as Database;
      if (db && typeof db === 'object' && Array.isArray(db.contratos)) return normalizar(db);
    }
  } catch {
    // localStorage indisponível ou corrompido: começa vazio (o backup existe para isso)
  }
  return bancoVazio();
}

function persistir(db: Database) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(db));
    erroPersistencia = null;
  } catch (e) {
    erroPersistencia = e instanceof Error ? e.message : 'Não foi possível salvar neste navegador.';
  }
}

/** Na versão online o banco vem do servidor e nada do cadastro fica gravado neste navegador. */
let aoMudarNaNuvem: ((db: Database) => void) | null = null;

/** Liga a versão online: `db` veio do servidor; cada escrita daqui em diante é entregue a `aoMudar`. */
export function ligarNuvem(db: Database, aoMudar: (db: Database) => void): void {
  aoMudarNaNuvem = aoMudar;
  mostrarDaNuvem(db);
}

/** Mostra o banco que chegou do servidor, sem mandar de volta. */
export function mostrarDaNuvem(db: Database): void {
  estado = db;
  ouvintes.forEach((o) => o());
}

export function getDb(): Database {
  if (!estado) estado = carregar();
  return estado;
}

export function atualizar(fn: (db: Database) => Database): void {
  estado = fn(getDb());
  if (aoMudarNaNuvem) aoMudarNaNuvem(estado);
  else if (typeof localStorage !== 'undefined') persistir(estado);
  ouvintes.forEach((o) => o());
}

export function substituirBanco(db: Database): void {
  atualizar(() => normalizar(db));
}

/** Só para testes: troca o banco sem tocar no localStorage. */
export function definirBancoParaTeste(db: Database): void {
  estado = db;
}

export const ultimoErroPersistencia = () => erroPersistencia;

export function inscrever(o: Ouvinte): () => void {
  ouvintes.add(o);
  return () => ouvintes.delete(o);
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (aoMudarNaNuvem || e.key !== CHAVE || !e.newValue) return;
    try {
      estado = normalizar(JSON.parse(e.newValue) as Database);
      ouvintes.forEach((o) => o());
    } catch {
      /* ignora */
    }
  });
}

/** Hook: o banco inteiro (referência estável até a próxima escrita). Derive com useMemo. */
export function useDb(): Database {
  return useSyncExternalStore(inscrever, getDb, getDb);
}

// ---------- lembrete de cópia de segurança ----------
const CHAVE_BACKUP = 'esquadro:ultimo-backup';
export function registrarBackupFeito(): void {
  try {
    localStorage.setItem(CHAVE_BACKUP, new Date().toISOString());
  } catch {
    /* ignora */
  }
}
export function ultimoBackup(): string | null {
  try {
    return localStorage.getItem(CHAVE_BACKUP);
  } catch {
    return null;
  }
}
