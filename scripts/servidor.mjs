// Sobe o `vite preview` do build (dist/) para os testes no navegador e derruba no fim.
// Roda o vite direto com o node (sem npx nem shell): sobe mais rápido e o processo
// morre junto quando o teste termina, sem deixar servidor órfão segurando a porta.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function subirPreview(porta, pasta = 'dist') {
  const url = `http://localhost:${porta}/`;
  const vite = path.join(raiz, 'node_modules', 'vite', 'bin', 'vite.js');
  const processo = spawn(process.execPath, [vite, 'preview', '--port', String(porta), '--strictPort', '--host', 'localhost', '--outDir', pasta], {
    cwd: raiz,
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let saida = '';
  processo.stderr.on('data', (d) => (saida += d));
  let terminou = false;
  processo.on('exit', () => (terminou = true));

  const parar = () => {
    if (!terminou) processo.kill();
  };
  process.on('exit', parar);

  for (let i = 0; i < 160; i++) {
    if (terminou) throw new Error(`vite preview parou ao subir na porta ${porta}: ${saida.trim() || 'sem mensagem'} (porta ocupada? rode o build antes?)`);
    try {
      if ((await fetch(url)).ok) return { url, parar };
    } catch {
      /* ainda subindo */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  parar();
  throw new Error(`vite preview não respondeu em ${url}`);
}
