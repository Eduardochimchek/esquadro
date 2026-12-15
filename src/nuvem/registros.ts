// O banco do Esquadro visto como registros soltos (coleção + id), que é como ele mora no servidor.
// Funções puras: diferença entre dois bancos, aplicar mudanças e saber se duas edições se cruzam.

import { bancoVazio, normalizar } from '../data/store';
import type { Database } from '../data/types';

export const COLECOES = ['pessoas', 'imoveis', 'contratos', 'pagamentos', 'lancamentos', 'repasses', 'documentos', 'atividades'] as const;
export type Colecao = (typeof COLECOES)[number] | 'escritorio';

type Dados = Record<string, unknown>;
export interface Registro {
  colecao: Colecao;
  id: string;
  dados: Dados;
}
export interface RegistroServidor extends Registro {
  excluido: boolean;
}
export interface Diferenca {
  gravar: Registro[];
  apagar: { colecao: Colecao; id: string }[];
}

const doEscritorio = (db: Database): Dados => ({ versao: db.versao, configurado: db.configurado, exemplo: db.exemplo, empresa: db.empresa });
const lista = (db: Database, c: (typeof COLECOES)[number]) => db[c] as unknown as (Dados & { id: string })[];

/** Texto do valor com as chaves em ordem: o servidor (jsonb) devolve os campos em outra ordem. */
function texto(v: unknown): string {
  return JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
}
const iguais = (a: unknown, b: unknown) => a === b || texto(a) === texto(b);

export function diferenca(antes: Database, depois: Database): Diferenca {
  const d: Diferenca = { gravar: [], apagar: [] };
  if (antes === depois) return d;
  if (!iguais(doEscritorio(antes), doEscritorio(depois))) d.gravar.push({ colecao: 'escritorio', id: 'escritorio', dados: doEscritorio(depois) });
  for (const colecao of COLECOES) {
    if (antes[colecao] === depois[colecao]) continue;
    const velhos = new Map(lista(antes, colecao).map((x) => [x.id, x]));
    const novos = new Map(lista(depois, colecao).map((x) => [x.id, x]));
    for (const [id, dados] of novos) if (!velhos.has(id) || !iguais(velhos.get(id), dados)) d.gravar.push({ colecao, id, dados });
    for (const id of velhos.keys()) if (!novos.has(id)) d.apagar.push({ colecao, id });
  }
  return d;
}

export const semDiferenca = (d: Diferenca) => !d.gravar.length && !d.apagar.length;

/** Aplica mudanças num banco, sem mutar. Coleção que não mudou mantém a identidade. */
export function aplicar(db: Database, d: Diferenca): Database {
  if (semDiferenca(d)) return db;
  const novo = { ...db } as Database;
  const escritorio = d.gravar.find((r) => r.colecao === 'escritorio');
  if (escritorio) Object.assign(novo, escritorio.dados);
  for (const colecao of COLECOES) {
    const gravar = new Map(d.gravar.filter((r) => r.colecao === colecao).map((r) => [r.id, r.dados]));
    const apagar = new Set(d.apagar.filter((r) => r.colecao === colecao).map((r) => r.id));
    if (!gravar.size && !apagar.size) continue;
    const itens: Dados[] = [];
    for (const x of lista(db, colecao)) {
      if (apagar.has(x.id)) continue;
      itens.push(gravar.get(x.id) ?? x);
      gravar.delete(x.id);
    }
    itens.push(...gravar.values());
    // as atividades são mostradas da mais nova para a mais velha
    if (colecao === 'atividades') itens.sort((a, b) => String(b.quando).localeCompare(String(a.quando)));
    (novo as unknown as Record<string, unknown>)[colecao] = itens;
  }
  return normalizar(novo);
}

export const mudancasComoDiferenca = (m: RegistroServidor[]): Diferenca => ({
  gravar: m.filter((r) => !r.excluido).map(({ colecao, id, dados }) => ({ colecao, id, dados })),
  apagar: m.filter((r) => r.excluido).map(({ colecao, id }) => ({ colecao, id })),
});

export const montar = (registros: RegistroServidor[]): Database => aplicar(bancoVazio(), mudancasComoDiferenca(registros));

// ---------- duas pessoas ao mesmo tempo ----------

/**
 * Sobre o que é a mudança: o próprio registro, o contrato dele (dois recebimentos do mesmo contrato
 * se cruzam), o imóvel (dois contratos no mesmo imóvel), o código e o CPF/CNPJ (não podem repetir).
 */
function assuntos(d: Diferenca, antes: Database): { donos: Set<string>; citados: Set<string>; apagados: Set<string> } {
  const donos = new Set<string>();
  const citados = new Set<string>();
  const apagados = new Set<string>();
  const anotar = (colecao: Colecao, id: string, dados: Dados | undefined) => {
    donos.add(id);
    if (!dados) return;
    if (dados.contratoId) donos.add(String(dados.contratoId));
    if (colecao === 'contratos' && dados.imovelId) donos.add(String(dados.imovelId));
    if (dados.codigo) donos.add(`${colecao}:${String(dados.codigo).toUpperCase()}`);
    if (colecao === 'pessoas' && dados.documento) donos.add(`doc:${String(dados.documento)}`);
    for (const k of ['inquilinoId', 'proprietarioId', 'pessoaId', 'imovelId', 'contratoId']) if (dados[k]) citados.add(String(dados[k]));
    if (Array.isArray(dados.fiadorIds)) for (const f of dados.fiadorIds) citados.add(String(f));
  };
  const velho = (colecao: Colecao, id: string) => (colecao === 'escritorio' ? undefined : lista(antes, colecao).find((x) => x.id === id));
  for (const r of d.gravar) {
    if (r.colecao === 'atividades') continue;
    anotar(r.colecao, r.id, r.dados);
    anotar(r.colecao, r.id, velho(r.colecao, r.id));
  }
  for (const r of d.apagar) {
    if (r.colecao === 'atividades') continue;
    anotar(r.colecao, r.id, velho(r.colecao, r.id));
    apagados.add(r.id);
  }
  return { donos, citados, apagados };
}

const cruza = (a: Set<string>, b: Set<string>) => [...a].some((x) => b.has(x));

/** As duas mudanças mexem na mesma coisa? (aí não dá para juntar sozinho) */
export function seCruzam(minha: Diferenca, deles: Diferenca, antes: Database): boolean {
  const a = assuntos(minha, antes);
  const b = assuntos(deles, antes);
  return cruza(a.donos, b.donos) || cruza(a.citados, b.apagados) || cruza(b.citados, a.apagados);
}
