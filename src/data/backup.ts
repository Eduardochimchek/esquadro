// Cópia de segurança completa: cadastro + arquivos (contratos digitalizados e fotos) num só .json.
// Os arquivos vão em base64; dá para restaurar em outro computador ou navegador.

import { apagarTodosArquivos, lerArquivo, salvarArquivo } from './arquivos';
import { getDb, normalizar, registrarBackupFeito } from './store';
import { restaurarBanco } from './actions';
import type { Database } from './types';

const FORMATO = 'esquadro-backup';

interface ArquivoCopia {
  id: string;
  mime: string;
  base64: string;
}

interface Copia {
  formato: typeof FORMATO;
  versao: 1;
  geradoEm: string;
  db: Database;
  arquivos: ArquivoCopia[];
}

function paraBase64(bytes: Uint8Array): string {
  let s = '';
  const passo = 0x8000;
  for (let i = 0; i < bytes.length; i += passo) s += String.fromCharCode(...bytes.subarray(i, i + passo));
  return btoa(s);
}

function deBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export async function gerarCopia(): Promise<Blob> {
  const db = getDb();
  const arquivos: ArquivoCopia[] = [];
  for (const d of db.documentos) {
    const blob = await lerArquivo(d.id).catch(() => undefined);
    if (!blob) continue;
    arquivos.push({ id: d.id, mime: blob.type || d.mime, base64: paraBase64(new Uint8Array(await blob.arrayBuffer())) });
  }
  const copia: Copia = { formato: FORMATO, versao: 1, geradoEm: new Date().toISOString(), db, arquivos };
  registrarBackupFeito();
  return new Blob([JSON.stringify(copia)], { type: 'application/json' });
}

export interface ResumoCopia {
  geradoEm: string;
  escritorio: string;
  pessoas: number;
  imoveis: number;
  contratos: number;
  arquivos: number;
}

export async function lerCopia(arquivo: Blob): Promise<{ copia: Copia; resumo: ResumoCopia }> {
  let dados: unknown;
  try {
    dados = JSON.parse(await arquivo.text());
  } catch {
    throw new Error('Este arquivo não é uma cópia do Esquadro.');
  }
  const c = dados as Partial<Copia>;
  if (!c || c.formato !== FORMATO || !c.db) throw new Error('Este arquivo não é uma cópia do Esquadro.');
  const db = normalizar(c.db);
  const copia: Copia = { formato: FORMATO, versao: 1, geradoEm: c.geradoEm ?? '', db, arquivos: Array.isArray(c.arquivos) ? c.arquivos : [] };
  return {
    copia,
    resumo: {
      geradoEm: copia.geradoEm,
      escritorio: db.empresa.nome,
      pessoas: db.pessoas.length,
      imoveis: db.imoveis.length,
      contratos: db.contratos.length,
      arquivos: copia.arquivos.length,
    },
  };
}

/** Substitui tudo pelo conteúdo da cópia. */
export async function restaurarCopia(copia: Copia): Promise<void> {
  await apagarTodosArquivos();
  for (const a of copia.arquivos) {
    if (typeof a?.id !== 'string' || typeof a?.base64 !== 'string') continue;
    await salvarArquivo(a.id, new Blob([deBase64(a.base64) as BlobPart], { type: a.mime || 'application/octet-stream' }));
  }
  restaurarBanco({ ...copia.db, configurado: true }, 'Cópia de segurança restaurada');
}
