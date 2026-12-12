// Capturas de tela do Esquadro (desktop e celular, claro e escuro) em docs/screenshots.
// Uso: npm run build && npm run screenshots   (filtrar: node scripts/screenshots.mjs inicio alugueis)
// Também confere: erro no console e rolagem horizontal da página em 390 px.
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { abrirNavegador } from './browser.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const saida = path.join(raiz, 'docs', 'screenshots');
const PORTA = Number(process.env.PORTA ?? 4331);
const URL_BASE = `http://localhost:${PORTA}/`;
const so = process.argv.slice(2);
const quer = (n) => so.length === 0 || so.some((s) => n.includes(s));

await mkdir(saida, { recursive: true });

const servidor = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', 'preview', '--port', String(PORTA), '--strictPort'], {
  cwd: raiz,
  stdio: 'ignore',
  shell: process.platform === 'win32',
});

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

const telas = [
  { nome: 'inicio', rota: '#/' },
  { nome: 'alugueis', rota: '#/alugueis' },
  { nome: 'contratos', rota: '#/contratos' },
  { nome: 'contrato', rota: '#/contratos/ex-c2' },
  { nome: 'imoveis', rota: '#/imoveis' },
  { nome: 'imoveis-quadro', rota: '#/imoveis?v=quadro' },
  { nome: 'imovel', rota: '#/imoveis/ex-i1' },
  { nome: 'pessoas', rota: '#/pessoas' },
  { nome: 'pessoa', rota: '#/pessoas/ex-p5' },
  { nome: 'repasses', rota: '#/repasses' },
  { nome: 'planilha', rota: '#/planilha' },
  { nome: 'ajustes', rota: '#/ajustes' },
  { nome: 'recibo', rota: null },
  { nome: 'demonstrativo', rota: null },
];

const problemas = [];

/** Fotos de mentira (desenhadas no navegador) para testar o carrossel. */
async function colocarFotos(pagina) {
  await pagina.goto(`${URL_BASE}#/imoveis/ex-i1`);
  await pagina.waitForSelector('.galeria, .galeria--vazia');
  const fotos = await pagina.evaluate(() => {
    const cores = [
      ['#c9d3cc', '#8ea596', '#f4efe2'],
      ['#e2d6c3', '#b59d78', '#fbf8f1'],
      ['#cfd9de', '#7f97a3', '#eef3f5'],
    ];
    return cores.map(([fundo, parede, janela], i) => {
      const c = document.createElement('canvas');
      c.width = 1200;
      c.height = 800;
      const g = c.getContext('2d');
      g.fillStyle = fundo;
      g.fillRect(0, 0, 1200, 800);
      g.fillStyle = parede;
      g.fillRect(0, 520, 1200, 280);
      g.fillStyle = janela;
      g.fillRect(180 + i * 60, 160, 360, 260);
      g.fillRect(700 - i * 40, 200, 240, 220);
      g.strokeStyle = 'rgba(0,0,0,.25)';
      g.lineWidth = 8;
      g.strokeRect(180 + i * 60, 160, 360, 260);
      return c.toDataURL('image/jpeg', 0.8).split(',')[1];
    });
  });
  const entrada = pagina.locator('input[type=file][accept^="image"]').first();
  await entrada.setInputFiles(fotos.map((b, i) => ({ name: `foto-${i + 1}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(b, 'base64') })));
  await pagina.waitForSelector('.galeria__foto img', { timeout: 10000 });
}

/** Documentos de mentira (folhas desenhadas) na pasta de um inquilino. */
async function guardarDocumentos(pagina) {
  await pagina.goto(`${URL_BASE}#/pessoas/ex-p5`);
  const folhas = await pagina.evaluate(() =>
    [0, 1].map((n) => {
      const c = document.createElement('canvas');
      c.width = 900;
      c.height = 1270;
      const g = c.getContext('2d');
      g.fillStyle = '#fdfdfb';
      g.fillRect(0, 0, 900, 1270);
      g.fillStyle = '#c9cfca';
      for (let i = 0; i < 34; i++) g.fillRect(90, 160 + i * 30, 720 - ((i * 37 + n * 50) % 260), 10);
      g.fillStyle = '#5a6866';
      g.fillRect(90, 80, 480, 26);
      return c.toDataURL('image/jpeg', 0.8).split(',')[1];
    }),
  );
  const docs = [
    ['contrato', 'Contrato de locação assinado.jpg'],
    ['identidade', 'RG e CPF.jpg'],
  ];
  for (const [i, [categoria, nome]] of docs.entries()) {
    await pagina.getByRole('button', { name: 'Guardar documento' }).first().click();
    await pagina.waitForSelector('dialog[open] #form-documento');
    await pagina.locator('dialog[open] select').first().selectOption(categoria);
    await pagina.locator('dialog[open] input[type=file]').first().setInputFiles({ name: nome, mimeType: 'image/jpeg', buffer: Buffer.from(folhas[i], 'base64') });
    await pagina.locator('dialog[open] button[type=submit]').click();
    await pagina.waitForFunction((n) => document.querySelectorAll('.arquivo').length >= n, i + 1, { timeout: 10000 });
    await pagina.waitForSelector('dialog[open] #form-documento', { state: 'detached' }).catch(() => undefined);
  }
}

try {
  await esperarServidor();
  const navegador = await abrirNavegador();

  for (const [modo, viewport] of [
    ['desktop', { width: 1366, height: 900 }],
    ['celular', { width: 390, height: 844 }],
  ]) {
    for (const tema of ['claro', 'escuro']) {
      const contexto = await navegador.newContext({ viewport, deviceScaleFactor: modo === 'celular' ? 2 : 1, colorScheme: tema === 'escuro' ? 'dark' : 'light', locale: 'pt-BR', hasTouch: modo === 'celular' });
      const pagina = await contexto.newPage();
      pagina.on('console', (m) => m.type() === 'error' && problemas.push(`${modo}/${tema} console: ${m.text()}`));
      pagina.on('pageerror', (e) => problemas.push(`${modo}/${tema} erro: ${e.message}`));

      // primeiro acesso
      await pagina.goto(URL_BASE);
      await pagina.waitForSelector('.boas-vindas');
      if (tema === 'claro' && quer('boas-vindas')) {
        await pagina.screenshot({ path: path.join(saida, `boas-vindas-${modo}.png`), fullPage: true });
        await pagina.screenshot({ path: path.join(saida, `boas-vindas-${modo}-tela.png`) });
      }
      await pagina.fill('.boas-vindas input', 'Prado Administração de Imóveis');
      // banco zerado
      await pagina.getByRole('button', { name: /Começar do zero/ }).click();
      await pagina.waitForSelector('.comecar');
      if (tema === 'claro' && quer('zerado')) await pagina.screenshot({ path: path.join(saida, `zerado-${modo}.png`), fullPage: true });
      // dados de exemplo
      await pagina.goto(`${URL_BASE}#/ajustes`);
      await pagina.getByRole('button', { name: 'Ver com dados de exemplo' }).click();
      await pagina.waitForSelector('.placar');
      if (tema === 'claro') {
        await colocarFotos(pagina);
        await guardarDocumentos(pagina);
      }

      for (const t of telas) {
        if (!quer(t.nome)) continue;
        if (tema === 'escuro' && !['inicio', 'contrato', 'alugueis', 'imovel', 'pessoa'].includes(t.nome)) continue;
        let rota = t.rota;
        if (t.nome === 'recibo') {
          const mes = await pagina.evaluate(() => JSON.parse(localStorage.getItem('esquadro:db')).pagamentos.find((p) => p.contratoId === 'ex-c1')?.ref);
          rota = `#/recibo/ex-c1/${mes}`;
        }
        if (t.nome === 'demonstrativo') {
          const d = new Date();
          const mes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          rota = `#/demonstrativo/ex-p1/${mes}`;
        }
        await pagina.goto(URL_BASE + rota);
        await pagina.waitForTimeout(350);
        await pagina.addStyleTag({ content: '.avisos{display:none!important}' });
        const larga = await pagina.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
        if (larga) problemas.push(`${modo}/${tema} ${t.nome}: rolagem horizontal (${await pagina.evaluate(() => document.documentElement.scrollWidth)} px)`);
        const base = `${t.nome}-${modo}${tema === 'escuro' ? '-escuro' : ''}`;
        await pagina.screenshot({ path: path.join(saida, `${base}.png`), fullPage: true });
        // versão "tela" (só o que cabe na tela): é a que vai para o README
        await pagina.screenshot({ path: path.join(saida, `${base}-tela.png`) });
      }

      // diálogo de pagamento (o formulário mais usado)
      if (quer('pagamento') && tema === 'claro') {
        await pagina.goto(`${URL_BASE}#/contratos/ex-c2`);
        await pagina.getByRole('button', { name: /Recebi/ }).first().click();
        await pagina.waitForSelector('dialog[open]');
        await pagina.waitForTimeout(300);
        await pagina.screenshot({ path: path.join(saida, `pagamento-${modo}.png`) });
      }
      await contexto.close();
    }
  }
  await navegador.close();
} finally {
  servidor.kill();
  if (process.platform === 'win32' && servidor.pid) spawn('taskkill', ['/pid', String(servidor.pid), '/T', '/F'], { stdio: 'ignore' });
}

if (problemas.length) {
  console.log('Problemas encontrados:\n' + [...new Set(problemas)].join('\n'));
  process.exitCode = 1;
} else console.log(`Capturas em ${saida}, sem erro no console nem rolagem lateral.`);
