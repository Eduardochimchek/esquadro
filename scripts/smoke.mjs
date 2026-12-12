// Teste de ponta a ponta no navegador (precisa de build antes: npm run build && npm run smoke).
// Fluxo: primeiro acesso, dados de exemplo, receber aluguel atrasado, recibo, baixar o cadastro
// em Excel, zerar o banco e importar a planilha de volta (tem de voltar tudo, sem duplicar).
import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { abrirNavegador } from './browser.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORTA = Number(process.env.PORTA ?? 4332);
const URL_BASE = `http://localhost:${PORTA}/`;

const servidor = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', 'preview', '--port', String(PORTA), '--strictPort'], {
  cwd: raiz,
  stdio: 'ignore',
  shell: process.platform === 'win32',
});

const passo = (t) => console.log(`ok  ${t}`);
function conferir(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function esperarServidor() {
  for (let i = 0; i < 160; i++) {
    try {
      if ((await fetch(URL_BASE)).ok) return;
    } catch {
      /* subindo */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('vite preview não respondeu');
}

const erros = [];
try {
  await esperarServidor();
  const navegador = await abrirNavegador();
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 900 }, locale: 'pt-BR', acceptDownloads: true });
  const pagina = await contexto.newPage();
  pagina.on('pageerror', (e) => erros.push(e.message));
  pagina.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  const banco = () => pagina.evaluate(() => JSON.parse(localStorage.getItem('esquadro:db')));

  await pagina.goto(URL_BASE);
  await pagina.waitForSelector('.boas-vindas');
  await pagina.fill('.boas-vindas input', 'Escritório de Teste');
  await pagina.getByRole('button', { name: /Ver com dados de exemplo/ }).click();
  await pagina.waitForSelector('.placar');
  passo('primeiro acesso e dados de exemplo');

  const antes = await banco();
  await pagina.goto(`${URL_BASE}#/contratos/ex-c2`);
  await pagina.getByRole('button', { name: /^Recebi / }).first().click();
  await pagina.waitForSelector('dialog[open] form#form-pagamento');
  await pagina.locator('dialog[open] button[type=submit]').click();
  await pagina.waitForFunction((n) => JSON.parse(localStorage.getItem('esquadro:db')).pagamentos.length === n + 1, antes.pagamentos.length);
  const pago = (await banco()).pagamentos.at(-1);
  conferir(pago.contratoId === 'ex-c2' && pago.multa > 0 && pago.juros > 0, 'pagamento atrasado sem multa e juros');
  passo(`aluguel atrasado recebido com multa e juros (${pago.valor / 100})`);

  await pagina.goto(`${URL_BASE}#/recibo/ex-c2/${pago.ref}`);
  await pagina.waitForSelector('.recibo');
  conferir((await pagina.textContent('.recibo')).includes('Damos plena quitação'), 'recibo sem quitação');
  passo('recibo');

  await pagina.goto(`${URL_BASE}#/planilha`);
  const [download] = await Promise.all([pagina.waitForEvent('download'), pagina.getByRole('button', { name: /Baixar cadastro/ }).click()]);
  const pasta = await mkdtemp(path.join(tmpdir(), 'esquadro-smoke-'));
  const arquivo = path.join(pasta, 'cadastro.xlsx');
  await download.saveAs(arquivo);
  const cheio = await banco();
  passo('cadastro baixado em Excel');

  await pagina.goto(`${URL_BASE}#/ajustes`);
  await pagina.getByRole('button', { name: /Apagar os dados de exemplo/ }).click();
  await pagina.locator('dialog[open]').getByRole('button', { name: 'Apagar tudo' }).click();
  await pagina.waitForSelector('.comecar');
  conferir((await banco()).contratos.length === 0, 'banco não zerou');
  passo('banco zerado (fica o nome do escritório)');

  await pagina.goto(`${URL_BASE}#/planilha`);
  await pagina.setInputFiles('input[type=file][accept^=".xlsx"]', arquivo);
  await pagina.waitForSelector('.previa');
  await pagina.locator('.previa__acoes .btn--primario').click();
  await pagina.waitForFunction(() => JSON.parse(localStorage.getItem('esquadro:db')).contratos.length > 0);
  const volta = await banco();
  for (const k of ['pessoas', 'imoveis', 'contratos', 'pagamentos']) {
    conferir(volta[k].length === cheio[k].length, `${k}: ${cheio[k].length} antes, ${volta[k].length} depois da importação`);
  }
  passo(`planilha importada de volta: ${volta.pessoas.length} pessoas, ${volta.imoveis.length} imóveis, ${volta.contratos.length} contratos, ${volta.pagamentos.length} pagamentos`);

  // de novo: tem de atualizar, não duplicar
  await pagina.setInputFiles('input[type=file][accept^=".xlsx"]', arquivo);
  await pagina.waitForSelector('.previa');
  await pagina.locator('.previa__acoes .btn--primario').click();
  await pagina.waitForTimeout(400);
  const deNovo = await banco();
  for (const k of ['pessoas', 'imoveis', 'contratos', 'pagamentos']) conferir(deNovo[k].length === volta[k].length, `${k} duplicou na segunda importação`);
  passo('segunda importação não duplica');

  // o modelo em branco não importa nada
  await pagina.setInputFiles('input[type=file][accept^=".xlsx"]', path.join(raiz, 'public', 'modelo-planilha-esquadro.xlsx'));
  await pagina.waitForSelector('.previa');
  conferir(await pagina.locator('.previa__acoes .btn--primario').isDisabled(), 'modelo em branco deveria vir sem nada para importar');
  passo('modelo em branco: nada para importar (linha de exemplo ignorada)');

  await navegador.close();
} finally {
  servidor.kill();
  if (process.platform === 'win32' && servidor.pid) spawn('taskkill', ['/pid', String(servidor.pid), '/T', '/F'], { stdio: 'ignore' });
}

if (erros.length) {
  console.log('Erros no navegador:\n' + erros.join('\n'));
  process.exitCode = 1;
} else console.log('Smoke ok.');
