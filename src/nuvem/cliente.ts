// Conversa com o Supabase: entrar, ler, gravar e guardar arquivos. Só entra no pacote da versão online.

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { ligarArquivosNaNuvem } from '../data/arquivos';
import { getDb, ligarNuvem, mostrarDaNuvem } from '../data/store';
import type { Database } from '../data/types';
import { CHAVE_NUVEM, definirConta, lerConta, URL_NUVEM } from './modo';
import type { RegistroServidor } from './registros';
import { Recusado, Sincronizador, type Servidor } from './sincronizador';

const BALDE = 'arquivos';
const INTERVALO = 15_000;

export const supabase: SupabaseClient = createClient(URL_NUVEM, CHAVE_NUVEM, { auth: { detectSessionInUrl: false, storageKey: 'esquadro:sessao' } });

export async function entrar(email: string, senha: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha });
  if (!error) return;
  if (error.code === 'invalid_credentials') throw new Error('E-mail ou senha não conferem.');
  if (error.status === 429) throw new Error('Muitas tentativas seguidas. Espere um minuto e tente de novo.');
  if (!error.status) throw new Error('Sem conexão com o servidor. Confira a internet e tente de novo.');
  throw new Error(`Não consegui entrar (${error.message}).`);
}

/** Com código = o servidor respondeu e recusou; sem código = nem chegou lá. */
function falha(e: { message: string; code?: string }): Error {
  return e.code ? new Recusado(e.message) : new Error(e.message);
}

function servidorDe(escritorio: string): Servidor {
  return {
    async ler(desde) {
      const { data, error } = await supabase.rpc('ler_mudancas', { p_escritorio: escritorio, p_desde: desde });
      if (error) throw falha(error);
      return data as { versao: number; registros: RegistroServidor[] };
    },
    async gravar({ id, base, dif }) {
      const { data, error } = await supabase.rpc('gravar_lote', { p_escritorio: escritorio, p_lote: id, p_base: base, p_gravar: dif.gravar, p_apagar: dif.apagar });
      if (error) throw falha(error);
      return data as { ok: boolean; versao: number };
    },
  };
}

/** Arquivos no servidor, numa pasta por escritório. Os já abertos ficam na memória até fechar a aba. */
function arquivosDe(escritorio: string) {
  const balde = supabase.storage.from(BALDE);
  const caminho = (id: string) => `${escritorio}/${id}`;
  const memoria = new Map<string, Blob>();
  // só apaga de verdade depois que o cadastro sem o arquivo chegou ao servidor
  const lixo = new Set<string>();
  return {
    async salvar(id: string, blob: Blob) {
      const { error } = await balde.upload(caminho(id), blob, { contentType: blob.type || 'application/octet-stream', upsert: true });
      if (error) throw new Error(`Não consegui enviar o arquivo. Confira a internet e tente de novo. (${error.message})`);
      lixo.delete(id);
      memoria.set(id, blob);
    },
    async ler(id: string) {
      const pronto = memoria.get(id);
      if (pronto) return pronto;
      const { data, error } = await balde.download(caminho(id));
      if (error || !data) return undefined;
      memoria.set(id, data);
      return data;
    },
    async apagar(id: string) {
      lixo.add(id);
    },
    async apagarTodos() {
      for (const d of getDb().documentos) lixo.add(d.id);
    },
    async limpar(db: Database) {
      const emUso = new Set(db.documentos.map((d) => d.id));
      const ids = [...lixo].filter((id) => !emUso.has(id));
      lixo.clear();
      for (const id of ids) memoria.delete(id);
      for (let i = 0; i < ids.length; i += 100) await balde.remove(ids.slice(i, i + 100).map(caminho));
    },
    esquecerLixo: () => lixo.clear(),
  };
}

export class SemEscritorio extends Error {}

/** Abre o escritório de quem entrou e liga a sincronização. Devolve como desligar. */
export async function abrirEscritorio(avisar: (texto: string) => void): Promise<() => void> {
  const { data: sessao } = await supabase.auth.getSession();
  const usuario = sessao.session?.user;
  if (!usuario) throw new Error('Entre de novo.');
  const { data, error } = await supabase.from('membros').select('escritorio_id').eq('usuario_id', usuario.id).order('criado_em').limit(1);
  if (error) throw falha(error);
  if (!data.length) throw new SemEscritorio();
  const escritorio = data[0].escritorio_id as string;

  const arquivos = arquivosDe(escritorio);
  const sinc = new Sincronizador(servidorDe(escritorio), {
    mostrar: mostrarDaNuvem,
    aoMudarEstado: (estado, detalhe) => {
      const c = lerConta();
      if (c) definirConta({ ...c, estado, detalhe });
    },
    aoDesfazer: () => {
      arquivos.esquecerLixo();
      avisar('Outra pessoa mudou a mesma coisa neste instante, e a sua mudança não entrou. A tela já está atualizada: confira e faça de novo se precisar.');
    },
    aoSalvar: (db) => void arquivos.limpar(db).catch(() => undefined),
  });
  const db = await sinc.iniciar();
  ligarArquivosNaNuvem(arquivos);
  definirConta({
    email: usuario.email ?? '',
    estado: 'salvo',
    deFora: () => sinc.deFora,
    async trocarSenha(nova) {
      const { error: e } = await supabase.auth.updateUser({ password: nova });
      if (!e) return;
      if (e.code === 'same_password') throw new Error('A senha nova é igual à atual.');
      if (e.code === 'weak_password') throw new Error('Senha fraca. Use pelo menos 10 letras e números.');
      throw new Error(`Não consegui trocar a senha (${e.message}).`);
    },
    async sair() {
      if (sinc.pendente) throw new Error('Ainda tem mudança indo para o servidor. Espere uns segundos e tente de novo.');
      await supabase.auth.signOut({ scope: 'local' });
    },
  });
  ligarNuvem(db, (novo) => sinc.mudou(novo));

  const buscar = () => {
    if (document.visibilityState === 'visible') void sinc.buscar();
  };
  const antesDeFechar = (e: BeforeUnloadEvent) => {
    if (sinc.pendente) e.preventDefault();
  };
  const relogio = setInterval(buscar, INTERVALO);
  document.addEventListener('visibilitychange', buscar);
  window.addEventListener('online', buscar);
  window.addEventListener('beforeunload', antesDeFechar);
  return () => {
    sinc.parar();
    clearInterval(relogio);
    document.removeEventListener('visibilitychange', buscar);
    window.removeEventListener('online', buscar);
    window.removeEventListener('beforeunload', antesDeFechar);
    definirConta(null);
  };
}
