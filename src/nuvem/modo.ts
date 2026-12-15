// A versão online é o mesmo sistema, montado com `vite --mode online` e os dois valores abaixo.
// Sem eles (demonstração, testes), tudo continua só neste navegador.
import { useSyncExternalStore } from 'react';
import type { Estado } from './sincronizador';

export const URL_NUVEM = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '';
export const CHAVE_NUVEM = (import.meta.env.VITE_SUPABASE_CHAVE as string | undefined) ?? '';
export const ONLINE = import.meta.env.MODE === 'online' && !!URL_NUVEM && !!CHAVE_NUVEM;

export interface Conta {
  email: string;
  estado: Estado;
  detalhe?: string;
  trocarSenha: (nova: string) => Promise<void>;
  sair: () => Promise<void>;
  /** muda quando entra alteração de outra pessoa */
  deFora: () => number;
}

let conta: Conta | null = null;
const ouvintes = new Set<() => void>();

export function definirConta(c: Conta | null): void {
  conta = c;
  ouvintes.forEach((o) => o());
}
export const lerConta = () => conta;
export const useConta = () =>
  useSyncExternalStore(
    (o) => {
      ouvintes.add(o);
      return () => ouvintes.delete(o);
    },
    lerConta,
    lerConta,
  );
