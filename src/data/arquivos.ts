// Arquivos (contratos digitalizados, documentos, fotos) guardados no IndexedDB do navegador.
// O cadastro (localStorage) guarda só os metadados (Documento); o conteúdo fica aqui, pela mesma id.

import { useEffect, useState } from 'react';

const NOME_BANCO = 'esquadro-arquivos';
const LOJA = 'arquivos';

let conexao: Promise<IDBDatabase> | null = null;

function abrir(): Promise<IDBDatabase> {
  if (!conexao) {
    conexao = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('Este navegador não guarda arquivos (IndexedDB indisponível). Saia da janela anônima.'));
        return;
      }
      const req = indexedDB.open(NOME_BANCO, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(LOJA)) req.result.createObjectStore(LOJA);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Não consegui abrir o armazenamento de arquivos.'));
    });
    conexao.catch(() => {
      conexao = null;
    });
  }
  return conexao;
}

function operacao<T>(modo: IDBTransactionMode, fn: (loja: IDBObjectStore) => IDBRequest): Promise<T> {
  return abrir().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(LOJA, modo);
        const req = fn(tx.objectStore(LOJA));
        tx.oncomplete = () => resolve(req.result as T);
        tx.onerror = () => reject(tx.error ?? new Error('Falha ao gravar o arquivo.'));
        tx.onabort = () =>
          reject(
            tx.error?.name === 'QuotaExceededError'
              ? new Error('Acabou o espaço para arquivos neste navegador. Faça a cópia de segurança e apague arquivos antigos.')
              : (tx.error ?? new Error('Gravação cancelada.')),
          );
      }),
  );
}

/** Na versão online os arquivos ficam no servidor (nuvem/cliente.ts), com as mesmas operações. */
export interface ArquivosNaNuvem {
  salvar(id: string, blob: Blob): Promise<unknown>;
  ler(id: string): Promise<Blob | undefined>;
  apagar(id: string): Promise<unknown>;
  apagarTodos(): Promise<unknown>;
}
let nuvem: ArquivosNaNuvem | null = null;
export const ligarArquivosNaNuvem = (a: ArquivosNaNuvem) => {
  nuvem = a;
};

export const salvarArquivo = (id: string, blob: Blob): Promise<unknown> => nuvem?.salvar(id, blob) ?? operacao<IDBValidKey>('readwrite', (l) => l.put(blob, id));
export const lerArquivo = (id: string): Promise<Blob | undefined> => nuvem?.ler(id) ?? operacao<Blob | undefined>('readonly', (l) => l.get(id));
export const apagarArquivo = (id: string): Promise<unknown> => nuvem?.apagar(id) ?? operacao<undefined>('readwrite', (l) => l.delete(id));
export const apagarTodosArquivos = (): Promise<unknown> => nuvem?.apagarTodos() ?? operacao<undefined>('readwrite', (l) => l.clear());

/** Pede ao navegador para não apagar os dados quando faltar espaço (Chrome/Edge concedem a sites usados com frequência). */
export async function pedirArmazenamentoPersistente(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

export async function espacoUsado(): Promise<{ usado: number; total: number } | null> {
  try {
    const e = await navigator.storage?.estimate?.();
    return e ? { usado: e.usage ?? 0, total: e.quota ?? 0 } : null;
  } catch {
    return null;
  }
}

// Cache de URLs (blob:) para não recriar a cada render; libera quando ninguém usa.
const urls = new Map<string, { url: string; usos: number }>();

/** URL temporária para mostrar um arquivo guardado (foto, PDF). */
export function useArquivoUrl(id: string | undefined): string | null {
  const [url, setUrl] = useState<string | null>(() => (id ? (urls.get(id)?.url ?? null) : null));
  useEffect(() => {
    if (!id) {
      setUrl(null);
      return;
    }
    let vivo = true;
    const existente = urls.get(id);
    if (existente) {
      existente.usos++;
      setUrl(existente.url);
    } else {
      lerArquivo(id)
        .then((blob) => {
          if (!vivo || !blob) return;
          const ja = urls.get(id);
          if (ja) {
            ja.usos++;
            setUrl(ja.url);
            return;
          }
          const u = URL.createObjectURL(blob);
          urls.set(id, { url: u, usos: 1 });
          setUrl(u);
        })
        .catch(() => setUrl(null));
    }
    return () => {
      vivo = false;
      const e = urls.get(id);
      if (!e) return;
      e.usos--;
      if (e.usos <= 0) {
        // espera um pouco: a mesma foto costuma reaparecer (galeria, miniatura)
        setTimeout(() => {
          const ainda = urls.get(id);
          if (ainda && ainda.usos <= 0) {
            URL.revokeObjectURL(ainda.url);
            urls.delete(id);
          }
        }, 5000);
      }
    };
  }, [id]);
  return url;
}

export async function abrirArquivoEmNovaAba(id: string): Promise<void> {
  const blob = await lerArquivo(id);
  if (!blob) throw new Error('O arquivo não foi encontrado (talvez tenha sido apagado ou o backup veio sem arquivos).');
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
