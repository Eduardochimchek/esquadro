// Gera o guia "Como preencher a planilha" (PDF completo + imagem do resumo) a partir do mesmo
// modelo.json que monta a planilha e o importador: se uma coluna mudar, o guia muda junto.
// Uso: npm run guia   (salva em docs/ e, com --downloads, também na pasta Downloads)
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { abrirNavegador } from './browser.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const modelo = JSON.parse(await readFile(path.join(raiz, 'src', 'planilha', 'modelo.json'), 'utf8'));

// exemplos: os mesmos da linha EXEMPLO da planilha (definidos no gerador em Python)
const py = spawnSync(
  'python',
  [
    '-c',
    `import importlib.util, json, sys, datetime
spec = importlib.util.spec_from_file_location('g', sys.argv[1]); g = importlib.util.module_from_spec(spec); spec.loader.exec_module(g)
def conv(v):
    if isinstance(v, (datetime.date, datetime.datetime)): return v.strftime('%d/%m/%Y')
    return v
print(json.dumps({a: {k: conv(v) for k, v in d.items()} for a, d in g.EXEMPLOS.items()}, ensure_ascii=False))`,
    path.join(raiz, 'scripts', 'gerar-modelo.py'),
  ],
  { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } },
);
if (py.status !== 0) throw new Error(py.stderr);
const exemplos = JSON.parse(py.stdout);

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function valorExemplo(col, v) {
  if (v == null || v === '') return '';
  if (col.tipo === 'pct') return `${String(+(v * 100).toFixed(2)).replace('.', ',')}%`;
  if (col.tipo === 'dinheiro') return Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
  return v;
}
// fonte embutida (página montada em memória não lê arquivo local)
const fonte = `data:font/woff2;base64,${(await readFile(path.join(raiz, 'node_modules', '@fontsource-variable', 'archivo', 'files', 'archivo-latin-wdth-normal.woff2'))).toString('base64')}`;

const ordem = [
  ['Proprietários', 'Quem é dono dos imóveis. Cada um já tem um código pronto: PRO-001, PRO-002...'],
  ['Imóveis', 'Um imóvel por linha. Na coluna Proprietário, o código do dono (PRO-001).'],
  ['Inquilinos', 'Quem aluga. Códigos INQ-001, INQ-002...'],
  ['Fiadores', 'Só se o contrato tiver fiador. Pode ficar vazia.'],
  ['Contratos', 'Liga tudo: imóvel (IMO-001) + inquilino (INQ-001) + fiador (FIA-001), com datas e valores.'],
  ['Pagamentos', 'Opcional. Aluguéis já pagos. Contrato antigo: em vez do histórico, use "Aluguéis pagos até" na aba Contratos. "Já repassado ao dono" em branco: Sim nos meses passados.'],
];

const abasHtml = modelo.abas
  .map((aba) => {
    const ex = exemplos[aba.chave] ?? {};
    const linhas = aba.colunas
      .filter((c) => c.tipo !== 'auto')
      .map(
        (c) => `<tr>
          <td><span class="col ${c.obrigatorio ? 'col--obrig' : ''}">${esc(c.titulo)}</span></td>
          <td class="ex">${esc(valorExemplo(c, ex[c.chave]))}</td>
          <td class="dica">${c.obrigatorio ? '<b>Obrigatório.</b> ' : ''}${esc(c.dica ?? '')}${c.lista ? ` <i>(escolha na setinha)</i>` : ''}</td>
        </tr>`,
      )
      .join('');
    return `<section class="aba">
      <h2>Aba “${esc(aba.nome)}”</h2>
      ${aba.descricao ? `<p class="desc">${esc(aba.descricao)}</p>` : ''}
      <table><thead><tr><th>Coluna</th><th>Exemplo</th><th>O que pôr</th></tr></thead><tbody>${linhas}</tbody></table>
    </section>`;
  })
  .join('');

const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>
@font-face { font-family: Archivo; src: url('${fonte}') format('woff2'); font-stretch: 62% 125%; font-weight: 100 900; }
@page { size: A4; margin: 14mm 14mm 16mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: Archivo, 'Segoe UI', sans-serif; color: #1f2a2e; font-size: 12.5px; line-height: 1.45; background: #fff; }
h1, h2, h3 { font-stretch: 76%; font-weight: 680; margin: 0; letter-spacing: -0.005em; }
h1 { font-size: 34px; line-height: 1.05; }
h2 { font-size: 20px; margin-bottom: 6px; }
.resumo { padding: 26px 28px 24px; width: 794px; background: #fafbf8; }
.marca { display: flex; align-items: center; gap: 10px; color: #2f5d50; font-weight: 700; font-stretch: 82%; font-size: 15px; margin-bottom: 16px; }
.lede { font-size: 15px; color: #44524f; margin: 8px 0 18px; max-width: 60ch; }
.passos { list-style: none; padding: 0; margin: 0 0 18px; border-top: 2px solid #1f2a2e; }
.passos li { display: grid; grid-template-columns: 34px 120px 1fr; gap: 10px; padding: 9px 0; border-bottom: 1px solid #dfe4df; align-items: baseline; }
.passos .n { font-size: 24px; font-weight: 700; font-stretch: 70%; color: #8a6a2a; line-height: 1; }
.passos b { font-size: 14px; }
.regras { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 22px; margin: 0 0 18px; padding: 0; list-style: none; }
.regras li { padding-left: 14px; position: relative; }
.regras li::before { content: ''; position: absolute; left: 0; top: 7px; width: 6px; height: 6px; background: #2f5d50; border-radius: 1px; }
.cores { display: flex; gap: 14px; flex-wrap: wrap; font-size: 12px; color: #44524f; margin-bottom: 16px; }
.col { display: inline-block; padding: 2px 7px; border-radius: 3px; background: #e8d8a8; font-weight: 600; white-space: nowrap; }
.col--obrig { background: #2f5d50; color: #fff; }
.col--auto { background: #e3e8e2; }
.ligacao { border: 1px solid #cfd6cf; border-radius: 6px; padding: 12px 14px; background: #fff; }
.ligacao p { margin: 4px 0 0; color: #44524f; }
.cod { font-weight: 700; color: #2f5d50; }
.fim { margin-top: 16px; padding: 12px 14px; background: #2f5d50; color: #fff; border-radius: 6px; font-size: 13px; }
.aba { break-inside: auto; margin-top: 22px; }
.aba h2 { break-after: avoid; }
.desc { color: #44524f; margin: 0 0 8px; }
table { width: 100%; border-collapse: collapse; }
th { text-align: left; font-size: 11px; color: #5a6866; font-weight: 600; border-bottom: 1px solid #1f2a2e; padding: 4px 6px 4px 0; }
td { border-bottom: 1px solid #e3e8e2; padding: 5px 8px 5px 0; vertical-align: top; }
tr { break-inside: avoid; }
td:first-child { width: 30%; }
td.ex { width: 24%; color: #44524f; font-variant-numeric: tabular-nums; }
td.dica { color: #1f2a2e; }
.quebra { break-before: page; }
.rodape { margin-top: 20px; color: #5a6866; font-size: 11px; }
</style></head><body>
<div class="resumo" id="resumo">
  <div class="marca"><svg width="26" height="26" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#2F5D50"/><path d="M8 6v18h18v-5H13V6z" fill="#E8D8A8"/></svg> Esquadro, administração de aluguéis</div>
  <h1>Como preencher a planilha de cadastro</h1>
  <p class="lede">Uma informação por coluna (rua numa, número noutra, CPF noutra). Preencha no seu tempo; depois é só subir o arquivo no sistema, sem digitar de novo.</p>
  <h2>Preencha nesta ordem</h2>
  <ol class="passos">${ordem.map(([a, t], i) => `<li><span class="n">${i + 1}</span><b>${a}</b><span>${t}</span></li>`).join('')}</ol>
  <h2>Regras simples</h2>
  <ul class="regras">
    <li>Comece na <b>linha 4</b>. A linha 2 é dica e a 3 é exemplo (pode deixar, o sistema ignora).</li>
    <li>Datas assim: <b>05/03/2026</b>. Mês de referência: <b>04/2026</b>.</li>
    <li>Valores sem R$: <b>1.850,00</b>. Percentual: <b>10%</b>.</li>
    <li>CPF e CNPJ com ou sem pontos. Telefone com DDD.</li>
    <li>Onde tem <b>setinha</b>, escolha da lista.</li>
    <li>Não mude o nome das abas nem os títulos da linha 1.</li>
    <li>Códigos não se repetem. Para mais linhas, siga a numeração (PRO-011, PRO-012...).</li>
    <li>Pode subir a planilha várias vezes: o que já existe é <b>atualizado</b>, não duplica.</li>
  </ul>
  <div class="cores"><span><span class="col col--obrig">Verde</span> obrigatório</span><span><span class="col">Amarelo</span> se tiver</span><span><span class="col col--auto">Cinza</span> preenche sozinho, não mexa</span></div>
  <div class="ligacao">
    <b>Como as abas se ligam</b>
    <p>O imóvel <span class="cod">IMO-001</span> é do proprietário <span class="cod">PRO-001</span>. O contrato <span class="cod">CON-001</span> diz: imóvel <span class="cod">IMO-001</span>, inquilino <span class="cod">INQ-001</span>, fiador <span class="cod">FIA-001</span>. Os pagamentos citam o contrato (<span class="cod">CON-001</span>).</p>
  </div>
  <div class="fim">Terminou (ou quer testar com poucos)? No sistema: menu <b>Planilha</b>, <b>Suba a planilha</b>. Ele confere linha por linha e mostra o que precisa corrigir antes de gravar.</div>
</div>
<div class="quebra"></div>
<div style="padding: 0 2px">
  <h1 style="font-size:26px">Cada coluna, aba por aba</h1>
  <p class="lede" style="font-size:13px">Colunas cinza (preenchidas sozinhas) não aparecem aqui.</p>
  ${abasHtml}
  <p class="rodape">Gerado a partir do modelo da planilha (versão ${modelo.versao}).</p>
</div>
</body></html>`;

const saidaDocs = path.join(raiz, 'docs');
await mkdir(saidaDocs, { recursive: true });
const pdf = path.join(saidaDocs, 'como-preencher-a-planilha.pdf');
const png = path.join(saidaDocs, 'como-preencher-a-planilha.png');

const navegador = await abrirNavegador();
const pagina = await navegador.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
await pagina.setContent(html, { waitUntil: 'load' });
await pagina.evaluate(() => document.fonts.ready);
await pagina.pdf({ path: pdf, format: 'A4', printBackground: true, margin: { top: '14mm', bottom: '16mm', left: '14mm', right: '14mm' } });
await pagina.locator('#resumo').screenshot({ path: png });
if (process.env.GUIA_PAGINA_INTEIRA) await pagina.screenshot({ path: process.env.GUIA_PAGINA_INTEIRA, fullPage: true });
await navegador.close();
console.log(`Guia: ${pdf}\nResumo em imagem: ${png}`);

if (process.argv.includes('--downloads')) {
  const destino = path.join(homedir(), 'Downloads');
  if (existsSync(destino)) {
    await copyFile(pdf, path.join(destino, 'Como preencher a planilha - Esquadro.pdf'));
    await copyFile(png, path.join(destino, 'Como preencher a planilha - Esquadro (resumo).png'));
    console.log(`Cópias em ${destino}`);
  }
}
