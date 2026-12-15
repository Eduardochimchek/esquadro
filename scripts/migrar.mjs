// Aplica no Supabase as migrações de supabase/migrations que ainda faltam (cada uma inteira ou nada).
// Usa a mesma tabela de controle da CLI do Supabase. Uso: npm run banco
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { conectar, raiz } from './banco.mjs';

const pasta = path.join(raiz, 'supabase', 'migrations');
const c = await conectar();
try {
  await c.query('create schema if not exists supabase_migrations');
  await c.query('create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text)');
  const feitas = new Set((await c.query('select version from supabase_migrations.schema_migrations')).rows.map((r) => r.version));
  const faltam = (await readdir(pasta)).filter((f) => f.endsWith('.sql') && !feitas.has(f.split('_')[0])).sort();
  for (const f of faltam) {
    const sql = await readFile(path.join(pasta, f), 'utf8');
    const [versao, ...nome] = f.replace(/\.sql$/, '').split('_');
    await c.query('begin');
    try {
      await c.query(sql);
      await c.query('insert into supabase_migrations.schema_migrations (version, statements, name) values ($1, $2, $3)', [versao, [sql], nome.join('_')]);
      await c.query('commit');
      console.log(`aplicada: ${f}`);
    } catch (e) {
      await c.query('rollback');
      throw new Error(`${f}: ${e.message}`);
    }
  }
  if (!faltam.length) console.log('Banco em dia, nada para aplicar.');
} finally {
  await c.end();
}
