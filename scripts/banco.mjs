// Conexão direta com o banco do Supabase (só nesta máquina: a senha está em .env.local, fora do git).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parseEnv } from 'node:util';
import pg from 'pg';

export const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function lerEnv(arquivo) {
  try {
    return parseEnv(readFileSync(path.join(raiz, arquivo), 'utf8'));
  } catch {
    throw new Error(`Falta o arquivo ${arquivo} na pasta do projeto (veja docs/ONLINE.md).`);
  }
}

export async function conectar() {
  const e = lerEnv('.env.local');
  const cliente = new pg.Client({
    host: e.BANCO_HOST,
    port: Number(e.BANCO_PORTA ?? 5432),
    user: e.BANCO_USUARIO,
    password: e.BANCO_SENHA,
    database: 'postgres',
    // o Supabase usa uma autoridade certificadora própria; a conexão é cifrada
    ssl: { rejectUnauthorized: false },
  });
  await cliente.connect();
  return cliente;
}
