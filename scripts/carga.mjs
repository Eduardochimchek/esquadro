// Teste de carga: importa uma planilha grande (250 imóveis, 250 contratos, ~1.600 pagamentos,
// digitada de vários jeitos) e mede o tempo da importação e de cada tela, no computador e no
// celular (com a CPU 4x mais lenta, como um aparelho simples). Precisa de build antes.
// Uso: npm run build && npm run carga
import { execFileSync } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { abrirNavegador } from './browser.mjs';
import { subirPreview } from './servidor.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORTA = Number(process.env.PORTA ?? 4334);
// limites (ms): acima disso a tela fica lenta para quem usa
const LIMITE_TELA = { computador: 1500, celular: 4000 };
const LIMITE_IMPORTACAO = 8000;

const erros = [];
let falhou = false;
let servidor;
try {
  servidor = await subirPreview(PORTA);
  const URL_BASE = servidor.url;
  const pasta = await mkdtemp(path.join(tmpdir(), 'esquadro-carga-'));
  const arquivo = path.join(pasta, 'planilha-grande.xlsx');
  const gerada = JSON.parse(execFileSync(process.platform === 'win32' ? 'python' : 'python3', [path.join(raiz, 'scripts', 'planilha-grande.py'), arquivo]).toString());
  console.log(`planilha: ${Object.entries(gerada).map(([k, v]) => `${v} ${k}`).join(', ')}`);

  const navegador = await abrirNavegador();
  const contexto = await navegador.newContext({ viewport: { width: 1366, height: 900 }, locale: 'pt-BR' });
  const pagina = await contexto.newPage();
  pagina.on('pageerror', (e) => erros.push(e.message));
  pagina.on('console', (m) => m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text()) && erros.push(m.text()));
  const banco = () => pagina.evaluate(() => JSON.parse(localStorage.getItem('esquadro:db')));

  await pagina.goto(URL_BASE);
  await pagina.waitForSelector('.boas-vindas');
  await pagina.fill('.boas-vindas input', 'Escritório Grande');
  await pagina.getByRole('button', { name: /Começar do zero/ }).click();
  await pagina.waitForSelector('.comecar');

  // importação: ler + conferir (prévia) e gravar
  await pagina.goto(`${URL_BASE}#/planilha`);
  let t0 = Date.now();
  await pagina.setInputFiles('input[type=file][accept^=".xlsx"]', arquivo);
  await pagina.waitForSelector('.previa', { timeout: 60000 });
  const tPrevia = Date.now() - t0;
  const previa = (await pagina.textContent('.previa')).replace(/\s+/g, ' ');
  const problemas = previa.match(/(\d+) linhas? precisa/)?.[1] ?? '0';
  t0 = Date.now();
  await pagina.locator('.previa__acoes .btn--primario').click();
  await pagina.waitForFunction(() => JSON.parse(localStorage.getItem('esquadro:db')).contratos.length > 0, null, { timeout: 60000 });
  const tGravar = Date.now() - t0;
  const db = await banco();
  const tamanho = await pagina.evaluate(() => localStorage.getItem('esquadro:db').length);
  console.log(`importação: prévia ${tPrevia} ms, gravar ${tGravar} ms; ${problemas} linhas com erro; banco com ${(tamanho / 1024).toFixed(0)} KB`);
  console.log(`  entrou: ${db.pessoas.length} pessoas, ${db.imoveis.length} imóveis, ${db.contratos.length} contratos, ${db.pagamentos.length} pagamentos`);
  if (problemas !== '0') {
    falhou = true;
    console.log(`FALHA  a planilha grande deveria entrar inteira: ${previa.slice(previa.indexOf('precisa') - 20, previa.indexOf('precisa') + 600)}`);
  }
  for (const [k, n] of [['imoveis', gerada.imoveis], ['contratos', gerada.contratos], ['pagamentos', gerada.pagamentos]]) {
    if (db[k].length !== n) {
      falhou = true;
      console.log(`FALHA  ${k}: ${n} na planilha, ${db[k].length} no sistema`);
    }
  }
  if (tPrevia + tGravar > LIMITE_IMPORTACAO) {
    falhou = true;
    console.log(`FALHA  importação lenta: ${tPrevia + tGravar} ms (limite ${LIMITE_IMPORTACAO})`);
  }

  const c = db.contratos[0];
  const rotas = ['/', '/alugueis', '/contratos', '/imoveis', '/imoveis?v=quadro', '/pessoas', '/repasses', '/planilha', `/contratos/${c.id}`, `/imoveis/${c.imovelId}`, `/pessoas/${c.inquilinoId}`, `/informe/proprietarios/${new Date().getMonth() < 5 ? new Date().getFullYear() - 1 : new Date().getFullYear()}`];

  async function medir(p, nome, limite) {
    const tempos = [];
    for (const r of rotas) {
      // ida e volta pelo início para a tela montar do zero
      await p.goto(`${URL_BASE}#/nao-existe`);
      await p.waitForSelector('main');
      const t = Date.now();
      await p.goto(`${URL_BASE}#${r}`);
      await p.waitForSelector('main h1, .recibo h1');
      await p.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
      tempos.push([r, Date.now() - t]);
    }
    const lentas = tempos.filter(([, ms]) => ms > limite);
    console.log(`${nome}: ${tempos.map(([r, ms]) => `${r} ${ms}`).join(' | ')}`);
    if (lentas.length) {
      falhou = true;
      console.log(`FALHA  telas lentas no ${nome} (limite ${limite} ms): ${lentas.map(([r, ms]) => `${r} ${ms} ms`).join(', ')}`);
    }
  }
  await medir(pagina, 'computador', LIMITE_TELA.computador);

  const cel = await navegador.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'pt-BR' });
  const pc = await cel.newPage();
  pc.on('pageerror', (e) => erros.push(`[celular] ${e.message}`));
  await pc.goto(URL_BASE);
  await pc.evaluate((d) => localStorage.setItem('esquadro:db', JSON.stringify(d)), db);
  const cdp = await cel.newCDPSession(pc);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await pc.reload();
  await medir(pc, 'celular (CPU 4x mais lenta)', LIMITE_TELA.celular);

  await navegador.close();
} catch (e) {
  falhou = true;
  console.log(`FALHA geral: ${e?.message ?? e}`);
} finally {
  servidor?.parar();
}
if (erros.length) {
  falhou = true;
  console.log('Erros no navegador:\n' + [...new Set(erros)].join('\n'));
}
if (falhou) process.exitCode = 1;
else console.log('Carga ok.');
