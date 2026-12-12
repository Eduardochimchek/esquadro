// Acessibilidade: roda o axe-core (regras WCAG 2.1 A e AA) em todas as telas, com dados de exemplo,
// no computador e no celular, no tema claro e no escuro, e com um diálogo aberto.
// Uso: npm run build && npm run acessibilidade
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { abrirNavegador } from './browser.mjs';
import { subirPreview } from './servidor.mjs';

const require = createRequire(import.meta.url);
const AXE = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8');
const PORTA = Number(process.env.PORTA ?? 4336);

const telas = ['/', '/alugueis', '/contratos', '/contratos/ex-c2', '/imoveis', '/imoveis?v=quadro', '/imoveis/ex-i1', '/pessoas', '/pessoas/ex-p5', '/repasses', '/planilha', '/ajustes'];
const ano = new Date().getMonth() < 5 ? new Date().getFullYear() - 1 : new Date().getFullYear();
const impressos = [`/informe/ex-p1/${ano}`, '/demonstrativo/ex-p1/' + new Date().toISOString().slice(0, 7)];

const servidor = await subirPreview(PORTA);
const navegador = await abrirNavegador();
const achados = new Map();
let falhou = false;

async function auditar(pagina, onde) {
  await pagina.addScriptTag({ content: AXE });
  const r = await pagina.evaluate(async () => {
    // eslint-disable-next-line no-undef
    const res = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }, resultTypes: ['violations'] });
    return res.violations.map((v) => ({ id: v.id, impacto: v.impact, ajuda: v.help, alvos: v.nodes.slice(0, 4).map((n) => `${n.target.join(' ')}${n.any[0]?.message ? ` (${n.any[0].message})` : ''}`) }));
  });
  for (const v of r) {
    const chave = `${v.id}`;
    const a = achados.get(chave) ?? { ...v, onde: [] };
    a.onde.push(`${onde}: ${v.alvos.join(' | ')}`);
    achados.set(chave, a);
  }
}

try {
  for (const [modo, viewport] of [['computador', { width: 1366, height: 900 }], ['celular', { width: 390, height: 844 }]]) {
    for (const tema of ['claro', 'escuro']) {
      const ctx = await navegador.newContext({ viewport, locale: 'pt-BR', colorScheme: tema === 'escuro' ? 'dark' : 'light', bypassCSP: true, isMobile: modo === 'celular', hasTouch: modo === 'celular' });
      const p = await ctx.newPage();
      await p.goto(servidor.url);
      await p.waitForSelector('.boas-vindas');
      if (modo === 'computador' && tema === 'claro') await auditar(p, 'boas-vindas');
      await p.fill('.boas-vindas input', 'Prado Administração de Imóveis');
      await p.getByRole('button', { name: /Começar do zero/ }).click();
      await p.waitForSelector('.comecar');
      if (tema === 'claro') await auditar(p, `${modo} banco zerado`);
      await p.goto(`${servidor.url}#/ajustes`);
      await p.getByRole('button', { name: 'Ver com dados de exemplo' }).click();
      await p.waitForSelector('.placar');
      for (const t of [...telas, ...(tema === 'claro' ? impressos : [])]) {
        await p.goto(`${servidor.url}#${t}`);
        await p.waitForTimeout(250);
        await auditar(p, `${modo}/${tema} ${t}`);
      }
      // diálogos: pagamento, cobrança e os cadastros do menu "Novo"
      const dialogo = async (nome, abrir) => {
        await p.goto(`${servidor.url}#/`);
        await p.waitForSelector('main h1');
        await abrir();
        await p.waitForSelector('dialog[open]');
        await p.waitForTimeout(250);
        await auditar(p, `${modo}/${tema} diálogo: ${nome}`);
        await p.keyboard.press('Escape');
      };
      await dialogo('pagamento', () => p.getByRole('button', { name: 'Recebi' }).first().click());
      await dialogo('cobrança', () => p.getByRole('button', { name: 'Cobrar' }).first().click());
      for (const item of ['Contrato de locação', 'Imóvel', 'Inquilino', 'Proprietário']) {
        await dialogo(item, async () => {
          await p.locator('.topo, header').first().getByRole('button', { name: 'Novo', exact: true }).click();
          await p.getByRole('menuitem', { name: item }).click();
        });
      }
      await ctx.close();
    }
  }
} catch (e) {
  falhou = true;
  console.log('FALHA ao rodar:', e.message);
} finally {
  await navegador.close();
  servidor.parar();
}

const ordem = { critical: 0, serious: 1, moderate: 2, minor: 3 };
const lista = [...achados.values()].sort((a, b) => ordem[a.impacto] - ordem[b.impacto]);
for (const v of lista) {
  console.log(`\n[${v.impacto}] ${v.id}: ${v.ajuda} (${v.onde.length} telas)`);
  for (const o of v.onde.slice(0, 6)) console.log(`   ${o}`);
}
const graves = lista.filter((v) => v.impacto === 'critical' || v.impacto === 'serious');
console.log(`\n${lista.length} regras com problema (${graves.length} graves).`);
if (graves.length || falhou) {
  console.log('Acessibilidade com problemas.');
  process.exit(1);
}
console.log('Acessibilidade ok.');
