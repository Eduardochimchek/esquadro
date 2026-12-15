// Bateria de ponta a ponta: usa o sistema como uma pessoa usaria, a partir do banco zerado.
// Precisa de build antes: npm run build && npm run bateria
// Cobre: primeiro acesso, ajustes com logo, cadastros (com CPF errado recusado), fotos do imóvel,
// contrato com fiador, receber (parcial, desfazer), cobrança avulsa, reajuste, mensagem no WhatsApp,
// pasta de documentos, recibo, repasse e demonstrativo, renovar, encerrar, exclusão bloqueada,
// cópia de segurança (com arquivos), planilha com erros, recarregar, rota inexistente e celular.
// Passos que dependem da internet (CEP, Banco Central) só avisam se falharem.
import { execFileSync } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { abrirNavegador } from './browser.mjs';
import { subirPreview } from './servidor.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORTA = Number(process.env.PORTA ?? 4333);
const URL_BASE = `http://localhost:${PORTA}/`;

let servidor;

const resultados = [];
const errosNavegador = [];
let falhou = false;
/** Depois de uma falha, fecha diálogos abertos para a próxima etapa não herdar o problema. */
let arrumar = async () => {};

async function etapa(nome, fn) {
  const t0 = Date.now();
  await arrumar().catch(() => {});
  try {
    const obs = await fn();
    resultados.push({ nome, ok: true });
    console.log(`ok     ${nome}${obs ? ` (${obs})` : ''}  ${Date.now() - t0} ms`);
  } catch (e) {
    falhou = true;
    resultados.push({ nome, ok: false });
    const linhas = String(e?.message ?? e)
      .split('\n')
      .filter((l) => l.trim() && !/^=+|Call log/.test(l.trim()));
    await arrumar().catch(() => {});
    console.log(`FALHA  ${nome}\n       ${linhas.slice(0, 3).join('\n       ')}`);
  }
}
/** Passo que depende de serviço de fora (BrasilAPI, Banco Central): só avisa. */
async function etapaDaInternet(nome, fn) {
  try {
    const obs = await fn();
    console.log(`ok     ${nome}${obs ? ` (${obs})` : ''}`);
  } catch (e) {
    console.log(`aviso  ${nome}: ${String(e?.message ?? e).split('\n')[0]} (serviço de fora, não conta como falha)`);
    await arrumar().catch(() => {});
  }
}
// datas relativas a hoje, para a bateria valer em qualquer dia (contrato começou há 3 meses, dia 10)
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const HOJE = new Date();
const mesesAtras = (n, dia) => new Date(HOJE.getFullYear(), HOJE.getMonth() - n, dia);
const INICIO = iso(mesesAtras(3, 10));
const PRIMEIRO_MES = iso(mesesAtras(2, 10)).slice(0, 7); // 1º vencimento: mês seguinte ao início
const MES_ATUAL = iso(HOJE).slice(0, 7);
const FIM = iso(mesesAtras(3 - 12, 9));
const FIM_RENOVADO = iso(mesesAtras(3 - 24, 9));

function conferir(cond, msg) {
  if (!cond) throw new Error(msg);
}

/** Imagem desenhada no navegador (nada de foto real). */
async function imagem(pagina, cor, largura = 900, altura = 600, tipo = 'image/jpeg') {
  const b64 = await pagina.evaluate(
    ([cor, largura, altura, tipo]) => {
      const c = document.createElement('canvas');
      c.width = largura;
      c.height = altura;
      const g = c.getContext('2d');
      g.fillStyle = cor;
      g.fillRect(0, 0, largura, altura);
      g.fillStyle = 'rgba(0,0,0,.3)';
      g.fillRect(largura * 0.2, altura * 0.3, largura * 0.4, altura * 0.3);
      return c.toDataURL(tipo, 0.85).split(',')[1];
    },
    [cor, largura, altura, tipo],
  );
  return Buffer.from(b64, 'base64');
}

try {
  servidor = await subirPreview(PORTA);
  const navegador = await abrirNavegador();
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 900 }, locale: 'pt-BR', acceptDownloads: true });
  const pagina = await contexto.newPage();
  pagina.setDefaultTimeout(8000);
  pagina.on('pageerror', (e) => errosNavegador.push(e.message));
  pagina.on('console', (m) => {
    // falha de rede de serviço de fora (CEP/BC sem internet) não é erro do sistema
    if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errosNavegador.push(m.text());
  });
  const banco = () => pagina.evaluate(() => JSON.parse(localStorage.getItem('esquadro:db')));
  const dialogo = () => pagina.locator('dialog[open]').last();
  const enviar = () => dialogo().locator('button[type=submit]').click();
  /** Campo do diálogo pelo rótulo exato (o rótulo de alguns selects também tem um botão "Novo"). */
  const campo = (rotulo) =>
    dialogo()
      .locator('label.campo')
      .filter({ has: pagina.locator(':scope > span', { hasText: new RegExp(`^${rotulo}$`) }) })
      .locator('select, input, textarea')
      .first();
  const avisos = () => pagina.locator('dialog[open] .avisos, body > .avisos, .avisos').last().textContent();
  // a CSP do sistema proíbe eval na página: a condição roda aqui no Node, lendo o banco a cada 100 ms
  const esperarBanco = async (fn, arg, ms = 8000) => {
    const fim = Date.now() + ms;
    for (;;) {
      if (fn(await banco(), arg)) return;
      if (Date.now() > fim) throw new Error(`banco não chegou no esperado: ${fn.toString().slice(0, 90)}`);
      await pagina.waitForTimeout(100);
    }
  };
  // o botão do rodapé do diálogo (um aviso com "Desfazer" também pode estar dentro dele)
  const confirmar = (botao) => pagina.locator('dialog[open]').last().getByRole('contentinfo').getByRole('button', { name: botao, exact: true }).click();
  const novo = async (item) => {
    await pagina.locator('.topo, header').first().getByRole('button', { name: 'Novo', exact: true }).click();
    await pagina.getByRole('menuitem', { name: item, exact: true }).click();
    await pagina.waitForSelector('dialog[open] form');
  };
  arrumar = async () => {
    for (let i = 0; i < 4 && (await pagina.locator('dialog[open]').count()); i++) await pagina.keyboard.press('Escape');
  };
  const pasta = await mkdtemp(path.join(tmpdir(), 'esquadro-bateria-'));
  const ids = {};

  await etapa('primeiro acesso: começar do zero', async () => {
    await pagina.goto(URL_BASE);
    await pagina.waitForSelector('.boas-vindas');
    await pagina.fill('.boas-vindas input', 'Imobiliária Bateria');
    await pagina.getByRole('button', { name: /Começar do zero/ }).click();
    await pagina.waitForSelector('.comecar');
    const db = await banco();
    conferir(db.configurado && !db.exemplo && db.pessoas.length === 0 && db.contratos.length === 0, 'banco não começou zerado');
    conferir((await pagina.locator('.marca').textContent()).includes('Imobiliária Bateria'), 'nome do escritório não aparece no topo');
  });

  await etapa('ajustes: CNPJ, PIX, logo e tema escuro', async () => {
    await pagina.goto(`${URL_BASE}#/ajustes`);
    await pagina.getByLabel('CNPJ ou CPF').fill('11.222.333/0001-81');
    await pagina.getByLabel('Chave PIX para receber aluguel').fill('aluguel@exemplo.com.br');
    await pagina.locator('input[type=file][accept^="image"]').first().setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: await imagem(pagina, '#2F5D50', 400, 160, 'image/png') });
    await pagina.waitForTimeout(400);
    await pagina.getByRole('button', { name: /^Salvar/ }).click();
    await esperarBanco((db) => db.empresa.documento === '11222333000181' && !!db.empresa.logo).catch(async (e) => {
      const em = (await banco()).empresa;
      throw new Error(`${e.message}; empresa: documento=${em.documento} logo=${!!em.logo}; aviso: ${await avisos().catch(() => '')}`);
    });
    conferir(await pagina.locator('.marca img').count(), 'logo não aparece no topo');
    await pagina.getByRole('radiogroup', { name: 'Tema' }).getByText('Escuro').click();
    conferir((await pagina.getAttribute('html', 'data-theme')) === 'dark', 'tema escuro não ligou');
    await pagina.getByRole('radiogroup', { name: 'Tema' }).getByText('Claro').click();
  });

  await etapa('proprietário: CPF errado é recusado, o certo entra', async () => {
    await pagina.goto(`${URL_BASE}#/pessoas?p=proprietario`);
    await pagina.getByRole('button', { name: 'Novo proprietário' }).first().click();
    await pagina.getByLabel('Nome completo').fill('Proprietária da Bateria');
    await pagina.getByLabel('CPF', { exact: true }).fill('123.456.789-00');
    await enviar();
    await pagina.waitForTimeout(300);
    conferir((await banco()).pessoas.length === 0, 'aceitou CPF com dígito errado');
    conferir(await dialogo().isVisible(), 'formulário fechou mesmo com erro');
    conferir(/CPF/i.test(await avisos()), 'não avisou do CPF errado');
    await pagina.getByLabel('CPF', { exact: true }).fill('529.982.247-25');
    await pagina.getByLabel('Telefone', { exact: true }).fill('51 3333 4444');
    await pagina.getByLabel('Banco').fill('Banco Fictício');
    await pagina.getByLabel('Chave PIX').fill('proprietaria@exemplo.com.br');
    await enviar();
    await esperarBanco((db) => db.pessoas.length === 1);
    const p = (await banco()).pessoas[0];
    conferir(p.papeis.includes('proprietario') && p.documento === '52998224725' && p.banco?.pix, 'proprietária gravada errada');
    ids.dono = p.id;
  });

  await etapa('mesmo CPF não cadastra duas vezes', async () => {
    await novo('Proprietário');
    await pagina.getByLabel('Nome completo').fill('Outra Pessoa');
    await pagina.getByLabel('CPF', { exact: true }).fill('529.982.247-25');
    await enviar();
    await pagina.waitForTimeout(300);
    conferir((await banco()).pessoas.length === 1, 'cadastrou CPF repetido');
    await dialogo().getByRole('button', { name: 'Cancelar' }).click();
  });

  await etapa('fiador e inquilino', async () => {
    await novo('Fiador');
    await pagina.getByLabel('Nome completo').fill('Fiador da Bateria');
    await pagina.getByLabel('CPF', { exact: true }).fill('111.444.777-35');
    await enviar();
    await esperarBanco((db) => db.pessoas.length === 2);
    await novo('Inquilino');
    await pagina.getByLabel('Nome completo').fill('Inquilina da Bateria');
    await pagina.getByLabel('CPF', { exact: true }).fill('987.654.321-00');
    await pagina.getByLabel('WhatsApp').fill('51 98888 7777');
    await pagina.getByLabel('E-mail').fill('inquilina@exemplo.com.br');
    await etapaDaInternet('CEP do inquilino preenche a cidade (BrasilAPI)', async () => {
      await campo('CEP').fill('90010-150');
      await pagina.waitForFunction(() => document.querySelector('dialog[open]') && [...document.querySelectorAll('dialog[open] label')].some((l) => l.textContent.startsWith('Cidade') && l.querySelector('input')?.value), null, { timeout: 8000 });
      return await campo('Cidade').inputValue();
    });
    await enviar();
    await esperarBanco((db) => db.pessoas.length === 3);
    const db = await banco();
    ids.fiador = db.pessoas.find((p) => p.papeis.includes('fiador')).id;
    ids.inquilina = db.pessoas.find((p) => p.papeis.includes('inquilino')).id;
  });

  await etapa('imóvel cadastrado', async () => {
    await novo('Imóvel');
    await pagina.getByLabel('Nome curto').fill('Apto 101 da Bateria');
    await campo('Proprietário').selectOption(ids.dono);
    await campo('Rua ou avenida').fill('Rua dos Testes');
    await campo('Número').fill('101');
    await enviar();
    await esperarBanco((db) => db.imoveis.length === 1);
    ids.imovel = (await banco()).imoveis[0].id;
  });

  await etapa('fotos do imóvel: enviar 3, trocar a capa, excluir uma', async () => {
    await pagina.goto(`${URL_BASE}#/imoveis/${ids.imovel}`);
    const fotos = [await imagem(pagina, '#c9d3cc'), await imagem(pagina, '#e2d6c3'), await imagem(pagina, '#cfd9de')];
    await pagina.locator('input[type=file][accept^="image"]').first().setInputFiles(fotos.map((buffer, i) => ({ name: `foto-${i + 1}.jpg`, mimeType: 'image/jpeg', buffer })));
    await esperarBanco((db) => db.imoveis[0].fotos.length === 3);
    const [, segunda] = (await banco()).imoveis[0].fotos;
    await pagina.getByRole('button', { name: 'Próxima foto' }).click();
    await pagina.getByRole('button', { name: /Usar como capa/ }).click();
    await esperarBanco((db, id) => db.imoveis[0].fotos[0] === id, segunda);
    await pagina.getByRole('button', { name: /Excluir esta/ }).click();
    await confirmar('Excluir');
    await esperarBanco((db) => db.imoveis[0].fotos.length === 2);
    await pagina.reload();
    await pagina.waitForSelector('.galeria__foto img');
    const carregou = await pagina.locator('.galeria__foto img').first().evaluate((img) => img.complete && img.naturalWidth > 0);
    conferir(carregou, 'foto não carregou depois de recarregar');
  });

  await etapa('contrato com fiador', async () => {
    await novo('Contrato de locação');
    await campo('Imóvel').selectOption(ids.imovel);
    await campo('Inquilino').selectOption(ids.inquilina);
    await campo('Início').fill(INICIO);
    await campo('Prazo em meses').fill('12');
    await campo('Aluguel').fill('1.500,00');
    await campo('Dia do vencimento').fill('10');
    // começou antes de hoje: tem de dizer até quando os aluguéis já estão acertados
    await dialogo().locator('label.opcao', { hasText: /^Fiador$/ }).click();
    await campo('Fiador').selectOption(ids.fiador);
    await enviar();
    await pagina.waitForTimeout(250);
    conferir((await banco()).contratos.length === 0, 'registrou o contrato antigo sem perguntar até quando está em dia');
    conferir(/acertados/.test(await avisos()), 'não explicou o que falta');
    conferir((await campo('Aluguéis já acertados').locator('option').count()) === 4, 'esperava 2 meses passados + "nenhum" + "escolha"');
    await campo('Aluguéis já acertados').selectOption('');
    await enviar();
    await esperarBanco((db) => db.contratos.length === 1);
    const c = (await banco()).contratos[0];
    conferir(c.aluguel === 150000 && c.fim === FIM && c.fiadorIds?.includes(ids.fiador), `contrato gravado errado: ${JSON.stringify({ aluguel: c.aluguel, fim: c.fim, fiadores: c.fiadorIds })}`);
    ids.contrato = c.id;
    await pagina.goto(`${URL_BASE}#/alugueis`);
    await pagina.waitForSelector('main');
    conferir((await pagina.locator('main').textContent()).includes('Inquilina da Bateria'), 'aluguel em atraso não aparece em Aluguéis');
  });

  await etapa('receber parte do aluguel atrasado e depois desfazer', async () => {
    await pagina.goto(`${URL_BASE}#/contratos/${ids.contrato}`);
    await pagina.getByRole('button', { name: /^Recebi / }).first().click();
    await pagina.waitForSelector('dialog[open] form#form-pagamento');
    await campo('Valor recebido').fill('800,00');
    await enviar();
    await esperarBanco((db) => db.pagamentos.length === 1);
    const pg = (await banco()).pagamentos[0];
    conferir(pg.ref === PRIMEIRO_MES && pg.valor === 80000, `pagamento parcial errado: ${pg.ref} ${pg.valor}`);
    conferir((await pagina.locator('main').textContent()).toLowerCase().includes('falta'), 'parcial não mostra o que falta');
    await pagina.getByRole('button', { name: 'desfazer', exact: true }).first().click();
    await confirmar('Desfazer');
    await esperarBanco((db) => db.pagamentos.length === 0);
    const t0 = Date.now();
    await pagina.waitForFunction(() => !document.querySelector('dialog[open]'), null, { timeout: 15000 });
    const ms = Date.now() - t0;
    conferir(ms < 1000, `a tela ficou travada ${ms} ms depois de desfazer (diálogo ainda aberto)`);
  });

  await etapa('receber o 1º aluguel inteiro com multa e juros (vence no mês seguinte ao início)', async () => {
    const t = [Date.now()];
    await pagina.getByRole('button', { name: /^Recebi / }).first().click();
    t.push(Date.now());
    await pagina.waitForSelector('dialog[open] form#form-pagamento');
    t.push(Date.now());
    await enviar();
    t.push(Date.now());
    await esperarBanco((db) => db.pagamentos.length === 1);
    t.push(Date.now());
    // o aviso do "Desfazer" anterior não pode ficar por cima do botão de salvar
    conferir(t[3] - t[2] < 1500, `o botão de salvar ficou ${t[3] - t[2]} ms coberto (aviso por cima?)`);
    const pg = (await banco()).pagamentos[0];
    conferir(pg.ref === PRIMEIRO_MES && pg.multa > 0 && pg.juros > 0 && pg.valor === 150000 + pg.multa + pg.juros, `pagamento errado: ${JSON.stringify(pg)}`);
    return `R$ ${(pg.valor / 100).toFixed(2)} com multa ${(pg.multa / 100).toFixed(2)} e juros ${(pg.juros / 100).toFixed(2)}`;
  });

  await etapa('cobrança avulsa no aluguel do mês', async () => {
    await pagina.getByRole('button', { name: /Cobrar ou descontar/ }).first().click();
    await pagina.waitForSelector('dialog[open] form#form-avulso');
    await campo('O quê').fill('Conserto da torneira');
    await campo('Valor').fill('120,00');
    await campo('No aluguel do mês').selectOption(MES_ATUAL).catch(() => campo('No aluguel do mês').fill(MES_ATUAL));
    await enviar();
    await esperarBanco((db) => db.lancamentos.length === 1);
    conferir((await pagina.locator('main').textContent()).includes('Conserto da torneira'), 'cobrança avulsa não aparece no contrato');
  });

  await etapa('mensagem de cobrança no WhatsApp', async () => {
    await pagina.getByRole('button', { name: /Mensagem/ }).first().click();
    const link = await dialogo().locator('a[href*="wa.me"]').getAttribute('href');
    const texto = decodeURIComponent(link.split('text=')[1] ?? '');
    conferir(link.startsWith('https://wa.me/5551988887777'), `link sem o WhatsApp da inquilina: ${link.slice(0, 40)}`);
    conferir(texto.includes('aluguel@exemplo.com.br'), 'mensagem sem a chave PIX do escritório');
    conferir(/PIX copia e cola, já com o valor de R\$/.test(texto) && /000201[^\n]+br\.gov\.bcb\.pix[^\n]+6304[0-9A-F]{4}/.test(texto), 'mensagem sem o PIX copia e cola');
    await dialogo().getByRole('button', { name: /Fechar|Cancelar/ }).first().click();
  });

  await etapa('reajuste longe do aniversário: Banco Central explica que o índice ainda não saiu', async () => {
    await pagina.getByRole('button', { name: 'Mais ações' }).click();
    await pagina.getByRole('menuitem', { name: 'Reajustar aluguel' }).click();
    await pagina.route('https://api.bcb.gov.br/**', (rota) =>
      rota.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' }),
    );
    await pagina.getByRole('button', { name: /Buscar .* no Banco Central/ }).click();
    await pagina.waitForFunction(() => /ainda não foi divulgado/.test(document.querySelector('dialog[open] .avisos')?.textContent ?? ''));
    await pagina.unroute('https://api.bcb.gov.br/**');
    await dialogo().getByRole('button', { name: 'Cancelar' }).click();
  });

  await etapa('reajuste de 4,5% a partir do próximo aniversário', async () => {
    await pagina.locator('dialog[open]').waitFor({ state: 'detached' }).catch(() => {});
    await pagina.getByRole('button', { name: 'Mais ações' }).click();
    await pagina.getByRole('menuitem', { name: 'Reajustar aluguel' }).click();
    await pagina.waitForSelector('dialog[open] form#form-reajuste');
    await campo('Percentual').fill('4,5');
    await enviar();
    await esperarBanco((db) => db.contratos[0].reajustes?.length === 1);
    const c = (await banco()).contratos[0];
    const r = c.reajustes[0];
    conferir(r.valorNovo === 156750, `aluguel reajustado errado: ${r.valorNovo}`);
    // depois de salvar, oferece a mensagem pronta para o inquilino
    await pagina.waitForSelector('dialog[open] textarea');
    conferir(/1\.567,50/.test(await pagina.locator('dialog[open] textarea').inputValue()), 'mensagem do reajuste sem o valor novo');
    await dialogo().getByRole('contentinfo').getByRole('button').first().click();
    return `de R$ 1.500,00 para R$ 1.567,50 a partir de ${r.aPartirDe ?? r.vigencia ?? '?'}`;
  });

  await etapa('pasta da inquilina: guardar e excluir documento', async () => {
    await pagina.goto(`${URL_BASE}#/pessoas/${ids.inquilina}`);
    await pagina.getByRole('button', { name: 'Mais ações' }).click();
    await pagina.getByRole('menuitem', { name: 'Guardar documento na pasta' }).click();
    await pagina.waitForSelector('dialog[open] form#form-documento');
    const folha = await imagem(pagina, '#fbf8f1', 600, 850);
    await dialogo().locator('input[type=file]').first().setInputFiles([
      { name: 'rg-frente.jpg', mimeType: 'image/jpeg', buffer: folha },
      { name: 'comprovante-renda.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% documento de teste\n%%EOF\n') },
    ]);
    await enviar();
    await esperarBanco((db) => db.documentos.filter((d) => d.pessoaId).length === 2);
    await pagina.waitForSelector('.arquivo__nome');
    conferir((await pagina.locator('.arquivo__nome').count()) === 2, 'pasta não mostra os 2 documentos');
    const nomes = await pagina.locator('.arquivo__nome').allTextContents();
    conferir(nomes.some((n) => /comprovante.renda/.test(n)), `nomes na pasta: ${nomes.join(', ')}`);
    await pagina.getByRole('button', { name: /^Excluir comprovante.renda/ }).click();
    await confirmar('Excluir');
    await esperarBanco((db) => db.documentos.filter((d) => d.pessoaId).length === 1);
  });

  await etapa('recibo do pagamento', async () => {
    await pagina.goto(`${URL_BASE}#/recibo/${ids.contrato}/${PRIMEIRO_MES}`);
    await pagina.waitForSelector('.recibo');
    const t = await pagina.textContent('.recibo');
    conferir(t.includes('Inquilina da Bateria') && t.includes('Damos plena quitação') && t.includes('Imobiliária Bateria'), 'recibo incompleto');
    conferir(/reais/.test(t), 'recibo sem valor por extenso');
  });

  await etapa('dono que aluga direto: sem repasse nem taxa, recibo no nome dele; desligar volta tudo', async () => {
    // A caixinha fica atrás do rótulo: o clique é no texto, como uma pessoa faria.
    const opcao = pagina.locator('label.opcao', { hasText: 'O dono aluga direto, sem imobiliária' });
    await pagina.goto(`${URL_BASE}#/ajustes`);
    await opcao.click();
    conferir(!(await pagina.getByLabel('Taxa de administração').count()), 'a taxa continua em Ajustes');
    await pagina.getByRole('button', { name: /^Salvar/ }).click();
    await esperarBanco((db) => db.empresa.imoveisProprios === true);
    conferir(!(await pagina.locator('.topo__nav').getByText('Repasses').count()), 'Repasses continua no menu');
    await pagina.goto(`${URL_BASE}#/recibo/${ids.contrato}/${PRIMEIRO_MES}`);
    await pagina.waitForSelector('.recibo');
    const t = await pagina.textContent('.recibo');
    conferir(t.includes('Recebi de') && t.includes('Dou plena quitação') && t.includes('Proprietária da Bateria') && !t.includes('Imobiliária Bateria'), 'recibo não saiu no nome do dono');
    await pagina.goto(`${URL_BASE}#/`);
    await pagina.locator('.placar').getByText('Falta receber').waitFor();
    conferir(!(await pagina.getByText(/^Repassar para/).count()), 'continua mandando repassar');
    await pagina.goto(`${URL_BASE}#/repasses`);
    await pagina.getByText('Aqui não tem repasse').waitFor();
    await pagina.goto(`${URL_BASE}#/ajustes`);
    await opcao.click();
    await pagina.getByRole('button', { name: /^Salvar/ }).click();
    await esperarBanco((db) => !db.empresa.imoveisProprios);
  });

  await etapa('repasse ao proprietário, demonstrativo e desfazer', async () => {
    await pagina.goto(`${URL_BASE}#/repasses`);
    await pagina.getByRole('button', { name: /Repassar tudo/ }).click();
    await esperarBanco((db) => db.repasses.length === 1);
    const r = (await banco()).repasses[0];
    const pg = (await banco()).pagamentos[0];
    // regra provisória (CLAUDE.md): taxa de 10% sobre aluguel + multa + juros recebidos
    conferir(r.valor === pg.valor - Math.round(pg.valor * 0.1), `repasse ${r.valor} (esperava ${pg.valor - Math.round(pg.valor * 0.1)})`);
    await pagina.goto(`${URL_BASE}#/demonstrativo/${ids.dono}/${pg.data.slice(0, 7)}`);
    await pagina.waitForSelector('.impressao');
    conferir((await pagina.textContent('body')).includes('Proprietária da Bateria'), 'demonstrativo sem o proprietário');
    await pagina.goto(`${URL_BASE}#/repasses`);
    await pagina.getByRole('button', { name: 'Desfazer', exact: true }).first().click();
    await confirmar('Desfazer');
    await esperarBanco((db) => db.repasses.length === 0);
  });

  await etapa('informe de rendimentos do ano (proprietária e inquilina)', async () => {
    await pagina.goto(`${URL_BASE}#/pessoas/${ids.dono}`);
    await pagina.getByRole('button', { name: 'Mais ações' }).click();
    await pagina.getByRole('menuitem', { name: /Informe de rendimentos/ }).click();
    await pagina.waitForURL(/#\/informe\//);
    const db = await banco();
    const ano = db.pagamentos[0].data.slice(0, 4);
    const doAno = db.pagamentos.filter((p) => p.data.startsWith(ano)).reduce((t, p) => t + p.valor, 0);
    const reais = (c) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(c / 100).replace(/\s/g, ' ');
    const texto = async () => (await pagina.textContent('.impressao')).replace(/\s/g, ' ');
    await pagina.goto(`${URL_BASE}#/informe/${ids.dono}/${ano}`);
    await pagina.waitForSelector('.informe');
    let t = await texto();
    conferir(t.includes('Proprietária da Bateria') && t.includes('Inquilina da Bateria'), 'informe sem proprietária ou inquilina');
    await pagina.goto(`${URL_BASE}#/informe/${ids.inquilina}/${ano}?como=inquilino`);
    await pagina.waitForSelector('.informe');
    t = await texto();
    conferir(t.includes('Informe de aluguéis pagos') && t.includes(reais(doAno)), `total pago ${reais(doAno)} não aparece no informe da inquilina`);
    await pagina.goto(`${URL_BASE}#/informe/proprietarios/${ano}`);
    await pagina.waitForSelector('.informe');
    return `total pago em ${ano}: ${reais(doAno)}`;
  });

  await etapa('não deixa excluir quem tem contrato', async () => {
    await pagina.goto(`${URL_BASE}#/pessoas/${ids.inquilina}`);
    await pagina.getByRole('button', { name: 'Mais ações' }).click();
    const excluir = pagina.getByRole('menuitem', { name: /Excluir/ });
    if (await excluir.count()) {
      await excluir.click();
      const conf = pagina.locator('dialog[open]').last().getByRole('button', { name: /Excluir/ });
      if (await conf.count()) await conf.click();
      await pagina.waitForTimeout(300);
    }
    conferir((await banco()).pessoas.some((p) => p.id === ids.inquilina), 'excluiu a inquilina com contrato');
  });

  await etapa('renovar por mais 12 meses', async () => {
    await pagina.goto(`${URL_BASE}#/contratos/${ids.contrato}`);
    await pagina.getByRole('button', { name: 'Mais ações' }).click();
    await pagina.getByRole('menuitem', { name: /Renovar/ }).click();
    await pagina.waitForSelector('dialog[open] form#form-renovar');
    await campo('Prorrogar por quantos meses').fill('12');
    await enviar();
    await esperarBanco((db) => db.contratos[0].fim === FIM_RENOVADO);
  });

  await etapa('cópia de segurança: baixar, apagar tudo e restaurar (com fotos e documentos)', async () => {
    const antes = await banco();
    await pagina.goto(`${URL_BASE}#/ajustes`);
    const [download] = await Promise.all([pagina.waitForEvent('download'), pagina.getByRole('button', { name: /Baixar cópia/ }).click()]);
    const copia = path.join(pasta, 'copia.json');
    await download.saveAs(copia);
    await pagina.getByRole('button', { name: /Apagar todo o cadastro/ }).click();
    await confirmar('Apagar tudo');
    await pagina.waitForSelector('.comecar');
    conferir((await banco()).contratos.length === 0, 'não apagou');
    await pagina.goto(`${URL_BASE}#/ajustes`);
    await pagina.locator('input[type=file][accept^=".json"]').setInputFiles(copia);
    await pagina.locator('dialog[open]').last().getByRole('button', { name: 'Restaurar', exact: true }).click();
    await esperarBanco((db, n) => db.contratos.length === 1 && db.documentos.length === n, antes.documentos.length);
    const depois = await banco();
    for (const k of ['pessoas', 'imoveis', 'contratos', 'pagamentos', 'documentos']) conferir(depois[k].length === antes[k].length, `${k}: ${antes[k].length} antes, ${depois[k].length} depois`);
    await pagina.goto(`${URL_BASE}#/imoveis/${ids.imovel}`);
    await pagina.waitForSelector('.galeria__foto img');
    conferir(await pagina.locator('.galeria__foto img').first().evaluate((img) => img.complete && img.naturalWidth > 0), 'foto não voltou com a cópia');
    return `${depois.documentos.length} arquivos de volta`;
  });

  await etapa('encerrar o contrato (entrega das chaves)', async () => {
    await pagina.goto(`${URL_BASE}#/contratos/${ids.contrato}`);
    await pagina.getByRole('button', { name: 'Mais ações' }).click();
    await pagina.getByRole('menuitem', { name: 'Encerrar contrato' }).click();
    await pagina.waitForSelector('dialog[open] form#form-encerrar');
    await campo('Entrega das chaves').fill(iso(HOJE));
    await enviar();
    await esperarBanco((db) => !!db.contratos[0].encerradoEm);
    const multa = (await banco()).lancamentos.find((l) => /saída antes/.test(l.descricao));
    // 3 aluguéis proporcionais ao que faltava (art. 4º da Lei do Inquilinato)
    conferir(multa && multa.valor > 0 && multa.valor < 3 * 156750, `multa por sair antes não lançada: ${JSON.stringify(multa)}`);
    return `multa por sair antes: R$ ${(multa.valor / 100).toFixed(2)} lançada no aluguel de ${multa.ref}`;
  });

  await etapa('planilha com erros: mostra cada problema e importa só o que está certo', async () => {
    const arquivo = path.join(pasta, 'planilha-com-erros.xlsx');
    execFileSync(process.platform === 'win32' ? 'python' : 'python3', [path.join(raiz, 'scripts', 'bateria-planilha.py'), arquivo]);
    const antes = await banco();
    await pagina.goto(`${URL_BASE}#/planilha`);
    await pagina.setInputFiles('input[type=file][accept^=".xlsx"]', arquivo);
    await pagina.waitForSelector('.previa');
    const previa = await pagina.textContent('.previa');
    for (const [aba, linha] of [['Proprietários', 5], ['Imóveis', 5], ['Contratos', 5], ['Pagamentos', 5]]) {
      conferir(new RegExp(`${aba}[^]{0,40}${linha}`).test(previa), `prévia não aponta o erro em ${aba}, linha ${linha}`);
    }
    conferir(/falta preencher/i.test(previa), 'linha sem nome não virou erro');
    conferir(/dígito/i.test(previa), 'CPF com dígito errado não avisou');
    conferir(/PRO-001 já é de Proprietária da Bateria/.test(previa), 'não avisou que o PRO-001 da planilha é outra pessoa');
    await pagina.locator('.previa__acoes .btn--primario').click();
    await esperarBanco((db, n) => db.contratos.length === n + 1, antes.contratos.length).catch(async (e) => {
      const d = await banco();
      throw new Error(`${e.message}; contratos ${antes.contratos.length} -> ${d.contratos.length}, pessoas ${antes.pessoas.length} -> ${d.pessoas.length}; prévia: ${previa.replace(/\s+/g, ' ').slice(0, 900)}`);
    });
    const db = await banco();
    conferir(db.pessoas.length === antes.pessoas.length + 2, `pessoas: ${antes.pessoas.length} -> ${db.pessoas.length} (esperava +2)`);
    conferir(db.imoveis.length === antes.imoveis.length + 1, 'imóveis: esperava +1');
    conferir(db.pagamentos.length === antes.pagamentos.length + 1, 'pagamentos: esperava +1');
    conferir(db.pessoas.find((p) => p.id === ids.dono)?.nome === 'Proprietária da Bateria', 'a planilha sobrescreveu a proprietária cadastrada pela tela');
    conferir(db.contratos.find((x) => x.id === ids.contrato)?.inquilinoId === ids.inquilina, 'a planilha sobrescreveu o contrato cadastrado pela tela');
    const c = db.contratos.find((x) => x.id !== ids.contrato);
    conferir(c?.aluguel === 230000, 'aluguel escrito "R$ 2.300,00" não converteu');
    return `novos com código ${db.pessoas.find((p) => p.nome === 'Dona Planilha Teste')?.codigo}, ${c.codigo}`;
  });

  await etapa('recarregar a página não perde nada', async () => {
    const antes = await banco();
    await pagina.reload();
    await pagina.waitForSelector('main');
    const depois = await banco();
    conferir(JSON.stringify(antes) === JSON.stringify(depois), 'banco mudou ao recarregar');
    conferir((await pagina.locator('.marca').textContent()).includes('Imobiliária Bateria'), 'nome do escritório sumiu');
  });

  await etapa('endereço que não existe e cadastro apagado', async () => {
    await pagina.goto(`${URL_BASE}#/nao-existe`);
    await pagina.waitForSelector('main');
    conferir(/não encontrad|não existe/i.test(await pagina.textContent('main')), 'rota inexistente sem aviso');
    await pagina.goto(`${URL_BASE}#/contratos/xyz`);
    conferir(/não encontrado/i.test(await pagina.textContent('main')), 'contrato inexistente sem aviso');
  });

  await etapa('todas as telas abrem sem erro', async () => {
    const rotas = ['/', '/alugueis', '/contratos', '/contratos?aba=encerrados', '/imoveis', '/imoveis?v=quadro', '/pessoas', '/pessoas?p=proprietario', '/pessoas?p=fiador', '/repasses', '/planilha', '/ajustes', `/pessoas/${ids.dono}`, `/imoveis/${ids.imovel}`, `/contratos/${ids.contrato}`, `/demonstrativo/${ids.dono}/${MES_ATUAL}`, `/informe/${ids.dono}/${MES_ATUAL.slice(0, 4)}`, `/informe/proprietarios/${MES_ATUAL.slice(0, 4)}`];
    const antes = errosNavegador.length;
    for (const r of rotas) {
      await pagina.goto(`${URL_BASE}#${r}`);
      await pagina.waitForSelector('#root > *');
      await pagina.waitForTimeout(80);
    }
    conferir(errosNavegador.length === antes, `erro no console: ${errosNavegador.slice(antes).join(' | ')}`);
    return `${rotas.length} telas`;
  });

  await etapa('celular (390 px): menu de baixo, "Mais" e sem rolagem para o lado', async () => {
    const cel = await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'pt-BR' });
    const p = await cel.newPage();
    p.on('pageerror', (e) => errosNavegador.push(`[celular] ${e.message}`));
    await p.goto(URL_BASE);
    const estado = await banco();
    await p.evaluate((db) => localStorage.setItem('esquadro:db', JSON.stringify(db)), estado);
    await p.reload();
    const largas = [];
    for (const r of ['/', '/alugueis', '/contratos', '/imoveis', '/pessoas', '/repasses', '/planilha', '/ajustes', `/contratos/${ids.contrato}`, `/pessoas/${ids.inquilina}`, `/imoveis/${ids.imovel}`]) {
      await p.goto(`${URL_BASE}#${r}`);
      await p.waitForSelector('main');
      await p.waitForTimeout(80);
      if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) largas.push(r);
    }
    conferir(!largas.length, `rolagem para o lado em ${largas.join(', ')}`);
    await p.goto(URL_BASE);
    await p.getByRole('button', { name: 'Mais' }).click();
    await p.locator('dialog[open]').getByRole('link', { name: /Repasses/ }).click();
    await p.waitForURL(/#\/repasses/);
    await p.goto(`${URL_BASE}#/contratos/${ids.contrato}`);
    await cel.close();
  });

  await etapaDaInternet('reajuste nos dados de exemplo: IGP-M de verdade do Banco Central', async () => {
    const ctx = await navegador.newContext({ viewport: { width: 1280, height: 900 }, locale: 'pt-BR' });
    const p = await ctx.newPage();
    try {
      await p.goto(URL_BASE);
      await p.waitForSelector('.boas-vindas');
      await p.fill('.boas-vindas input', 'Exemplo');
      await p.getByRole('button', { name: /Ver com dados de exemplo/ }).click();
      await p.waitForSelector('.placar');
      await p.goto(`${URL_BASE}#/contratos/ex-c5`);
      await p.getByRole('button', { name: 'Mais ações' }).click();
      await p.getByRole('menuitem', { name: 'Reajustar aluguel' }).click();
      await p.getByRole('button', { name: /Buscar .* no Banco Central/ }).click();
      await p.waitForFunction(
        () => {
          const l = [...document.querySelectorAll('dialog[open] label')].find((x) => x.textContent.startsWith('Percentual'));
          const aviso = document.querySelector('dialog[open] .avisos')?.textContent;
          if (aviso) throw new Error(aviso);
          return l?.querySelector('input')?.value;
        },
        null,
        { timeout: 15000 },
      );
      const pct = await p.locator('dialog[open] label.campo', { hasText: /^Percentual/ }).locator('input').inputValue();
      const nota = (await p.locator('dialog[open] form#form-reajuste').textContent()).match(/(IGP-M|IPCA|INPC) de \S+ de \d{4} a \S+ de \d{4}/)?.[0];
      return `${pct}%${nota ? `, ${nota}` : ''}`;
    } finally {
      await ctx.close();
    }
  });

  await navegador.close();
} catch (e) {
  falhou = true;
  console.log(`FALHA geral: ${e?.message ?? e}`);
} finally {
  servidor?.parar();
}

const ok = resultados.filter((r) => r.ok).length;
console.log(`\n${ok} de ${resultados.length} etapas passaram.`);
if (errosNavegador.length) {
  falhou = true;
  console.log('Erros no navegador:\n' + [...new Set(errosNavegador)].join('\n'));
}
if (falhou) process.exitCode = 1;
else console.log('Bateria ok.');
