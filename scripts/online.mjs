// A versão online de ponta a ponta no Supabase de verdade, com dois aparelhos e logins de teste.
// Cria um escritório só para o teste e apaga tudo no fim (logins, registros e arquivos).
// Não toca em outros escritórios. Precisa de .env.local e .env.online.local. Uso: npm run online
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createClient } from '@supabase/supabase-js';
import { abrirNavegador } from './browser.mjs';
import { conectar, lerEnv } from './banco.mjs';
import { subirPreview } from './servidor.mjs';

const AXE = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const env = lerEnv('.env.online.local');
const marca = randomBytes(4).toString('hex');
const senha = `Teste-${randomBytes(9).toString('base64url')}-1`;
const pessoas = { a: `teste-a-${marca}@example.com`, b: `teste-b-${marca}@example.com`, fora: `teste-fora-${marca}@example.com` };
const escritorio = randomUUID();
const banco = await conectar();
let falhas = 0;
const conferir = (ok, texto) => {
  if (!ok) throw new Error(texto);
};
async function etapa(nome, fn) {
  const t = Date.now();
  try {
    await fn();
    console.log(`ok     ${nome}  ${Date.now() - t} ms`);
  } catch (e) {
    falhas++;
    console.log(`FALHOU ${nome}\n       ${String(e.message).split('\n').slice(0, 4).join('\n       ')}`);
  }
}

async function criarLogin(email) {
  const id = randomUUID();
  await banco.query(
    `insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
     values ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', $2, extensions.crypt($3, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '')`,
    [id, email, senha],
  );
  await banco.query(
    `insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
     values (gen_random_uuid(), $1::uuid, $1::text, 'email', jsonb_build_object('sub', $1::text, 'email', $2::text, 'email_verified', true), now(), now(), now())`,
    [id, email],
  );
  return id;
}
const registros = async (colecao) => (await banco.query('select dados from public.registros where escritorio_id = $1 and colecao = $2 and not excluido order by ordem', [escritorio, colecao])).rows.map((r) => r.dados);
async function esperar(fn, texto, ms = 12000) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`não aconteceu a tempo: ${texto}`);
}

const errosNaPagina = [];
let servidor;
let navegador;
try {
  const [a, b] = [await criarLogin(pessoas.a), await criarLogin(pessoas.b)];
  await criarLogin(pessoas.fora);
  await banco.query('insert into public.escritorios (id, nome) values ($1, $2)', [escritorio, `Teste ${marca}`]);
  await banco.query('insert into public.membros (escritorio_id, usuario_id, nome) values ($1, $2, $3), ($1, $4, $5)', [escritorio, a, 'A', b, 'B']);

  servidor = await subirPreview(4378, 'dist-online');
  navegador = await abrirNavegador();
  const abrir = async (email) => {
    const ctx = await navegador.newContext({ viewport: { width: 1280, height: 900 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errosNaPagina.push(e.message));
    await p.goto(servidor.url);
    await p.getByLabel('E-mail').fill(email);
    await p.getByLabel('Senha').fill(senha);
    await p.getByRole('button', { name: 'Entrar' }).click();
    return p;
  };
  const cliente = async (email) => {
    const c = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_CHAVE, { auth: { persistSession: false } });
    if (email) conferir(!(await c.auth.signInWithPassword({ email, password: senha })).error, `login de ${email}`);
    return c;
  };
  const buscarAgora = (p) => p.evaluate(() => window.dispatchEvent(new Event('online')));
  let pa;
  let pb;

  await etapa('senha errada é recusada; tela de entrada acessível', async () => {
    const p = await (await navegador.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await p.goto(servidor.url);
    await p.getByLabel('E-mail').fill(pessoas.a);
    await p.getByLabel('Senha').fill('errada');
    await p.getByRole('button', { name: 'Entrar' }).click();
    await p.getByText('E-mail ou senha não conferem.').waitFor();
    conferir(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'rolagem lateral no celular');
    for (const tema of ['light', 'dark']) {
      await p.evaluate((t) => document.documentElement.setAttribute('data-theme', t), tema);
      await p.addScriptTag({ content: AXE }).catch(() => p.evaluate(AXE));
      const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map((x) => `${x.id}: ${x.nodes[0].target}`));
      conferir(!v.length, `acessibilidade (${tema}): ${v.join('; ')}`);
    }
    if (process.env.CAPTURAS) await p.screenshot({ path: `${process.env.CAPTURAS}/entrada.png` });
    await p.context().close();
  });

  await etapa('login sem escritório não entra', async () => {
    const p = await abrir(pessoas.fora);
    await p.getByText('Falta liberar o seu acesso.').waitFor();
    await p.context().close();
  });

  await etapa('A entra e dá nome ao escritório', async () => {
    pa = await abrir(pessoas.a);
    await pa.getByLabel('Nome do escritório ou imobiliária').fill('Imobiliária Teste');
    conferir(!(await pa.getByText('Ver com dados de exemplo').count()), 'versão online não devia oferecer dados de exemplo');
    await pa.getByRole('button', { name: /Começar do zero/ }).click();
    await pa.locator('.marca__nome', { hasText: 'Imobiliária Teste' }).waitFor();
    await esperar(async () => (await registros('escritorio'))[0]?.empresa?.nome === 'Imobiliária Teste', 'nome no servidor');
  });

  await etapa('cadastra pela tela e chega ao servidor', async () => {
    await pa.goto(`${servidor.url}#/pessoas?p=proprietario`);
    await pa.getByRole('button', { name: 'Novo proprietário' }).first().click();
    await pa.getByLabel('Nome completo').fill('Dona Ficticia');
    await pa.locator('dialog[open] button[type=submit]').click();
    await esperar(async () => (await registros('pessoas')).some((p) => p.nome === 'Dona Ficticia'), 'pessoa no servidor');
    conferir(await pa.evaluate(() => localStorage.getItem('esquadro:db') === null), 'o cadastro não devia ficar gravado no navegador');
  });

  await etapa('B entra em outro aparelho e vê o que A cadastrou', async () => {
    pb = await abrir(pessoas.b);
    await pb.locator('.marca__nome', { hasText: 'Imobiliária Teste' }).waitFor();
    await pb.goto(`${servidor.url}#/pessoas?p=proprietario`);
    await pb.getByText('Dona Ficticia').first().waitFor();
  });

  await etapa('B muda os dados do escritório e A recebe sem recarregar', async () => {
    await pb.goto(`${servidor.url}#/ajustes`);
    await pb.getByLabel('CRECI').fill('12345');
    await pb.getByRole('button', { name: /^Salvar/ }).click();
    await esperar(async () => (await registros('escritorio'))[0].empresa.creci === '12345', 'CRECI no servidor');
    await pa.goto(`${servidor.url}#/ajustes`);
    await buscarAgora(pa);
    await esperar(async () => (await pa.getByLabel('CRECI').inputValue()) === '12345', 'CRECI na tela de A');
  });

  await etapa('os dois mudam a mesma coisa: vale a primeira, o outro é avisado', async () => {
    await pb.getByLabel('CRECI').fill('22222');
    await pa.getByLabel('CRECI').fill('11111');
    await pa.getByRole('button', { name: /^Salvar/ }).click();
    await esperar(async () => (await registros('escritorio'))[0].empresa.creci === '11111', 'CRECI de A');
    await pb.getByRole('button', { name: /^Salvar/ }).click();
    await pb.getByText('Outra pessoa mudou a mesma coisa').waitFor();
    conferir((await registros('escritorio'))[0].empresa.creci === '11111', 'a mudança de B passou por cima');
    await esperar(async () => (await pb.getByLabel('CRECI').inputValue()) === '11111', 'tela de B atualizada');
  });

  await etapa('sem internet avisa, guarda e manda quando volta', async () => {
    await pa.context().setOffline(true);
    await pa.getByLabel('CRECI').fill('33333');
    await pa.getByRole('button', { name: /^Salvar/ }).click();
    await pa.getByText('Sem conexão: as últimas mudanças').waitFor();
    await pa.context().setOffline(false);
    await esperar(async () => (await registros('escritorio'))[0].empresa.creci === '33333', 'mudança depois da internet voltar', 20000);
    await pa.getByText('Sem conexão: as últimas mudanças').waitFor({ state: 'detached' });
  });

  await etapa('foto enviada por A aparece para B e some do servidor ao excluir', async () => {
    await pa.evaluate(() => (location.hash = '#/imoveis'));
    await pa.getByRole('button', { name: /Cadastrar imóvel/ }).first().click();
    const d = pa.locator('dialog[open]');
    await d.getByLabel('Nome curto').fill('Kitnet 1');
    await d.getByLabel('Rua ou avenida').fill('Rua das Flores');
    await d.locator('select').first().selectOption({ label: 'Dona Ficticia' });
    await pa.locator('button[form=form-imovel]').click();
    await esperar(async () => (await registros('imoveis')).length === 1, 'imóvel no servidor');
    const [im] = await registros('imoveis');
    await pa.evaluate((id) => (location.hash = `#/imoveis/${id}`), im.id);
    const png = await pa.evaluate(async () => {
      const c = document.createElement('canvas');
      c.width = 600;
      c.height = 400;
      c.getContext('2d').fillRect(0, 0, 600, 200);
      return c.toDataURL('image/png').split(',')[1];
    });
    await pa.locator('input[type=file][accept^="image"]').first().setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    const noBalde = async () => (await banco.query("select count(*)::int as n from storage.objects where bucket_id = 'arquivos' and name like $1", [`${escritorio}/%`])).rows[0].n;
    await esperar(async () => (await registros('imoveis'))[0].fotos.length === 1 && (await noBalde()) === 1, 'foto no servidor');
    await buscarAgora(pb);
    await pb.evaluate((id) => (location.hash = `#/imoveis/${id}`), im.id);
    await pb.waitForFunction(() => [...document.querySelectorAll('.galeria img')].some((i) => i.src.startsWith('blob:') && i.naturalWidth > 0));
    await pa.getByRole('button', { name: /Excluir esta/ }).click();
    await pa.locator('dialog[open]').getByRole('button', { name: 'Excluir' }).click();
    await esperar(async () => (await noBalde()) === 0, 'arquivo apagado do servidor');
  });

  await etapa('restaurar a cópia de segurança de outro computador leva tudo, com os arquivos', async () => {
    const agora = new Date().toISOString();
    const db = {
      versao: 2,
      configurado: true,
      empresa: { nome: 'Imobiliária Restaurada', multaPadrao: 1000, jurosPadrao: 100, taxaAdmPadrao: 1000, avisoContratoDias: 90, avisoAluguelDias: 5 },
      pessoas: Array.from({ length: 300 }, (_, i) => ({ id: `r-p${i}`, papeis: ['inquilino'], tipo: 'PF', nome: `Inquilino ${String(i).padStart(3, '0')}`, criadoEm: agora })),
      documentos: [{ id: `r-d-${marca}`, nome: 'Contrato assinado', categoria: 'contrato', mime: 'text/plain', tamanho: 4, pessoaId: 'r-p0', criadoEm: agora }],
    };
    const copia = { formato: 'esquadro-backup', versao: 1, geradoEm: agora, db, arquivos: [{ id: `r-d-${marca}`, mime: 'text/plain', base64: Buffer.from('teste').toString('base64') }] };
    await pa.evaluate(() => (location.hash = '#/ajustes'));
    await pa.locator('input[type=file][accept^=".json"]').setInputFiles({ name: 'copia.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(copia)) });
    await pa.locator('dialog[open]').getByRole('button', { name: 'Restaurar', exact: true }).click();
    await esperar(async () => (await registros('pessoas')).length === 300, '300 pessoas no servidor');
    conferir(!(await registros('pessoas')).some((x) => x.nome === 'Dona Ficticia'), 'sobrou cadastro de antes da cópia');
    conferir((await registros('documentos')).length === 1, 'documento não veio');
    const arq = await (await cliente(pessoas.b)).storage.from('arquivos').download(`${escritorio}/r-d-${marca}`);
    conferir((await arq.data?.text()) === 'teste', 'o conteúdo do arquivo não veio');
    await buscarAgora(pb);
    await pb.locator('.marca__nome', { hasText: 'Imobiliária Restaurada' }).waitFor();
  });

  for (const [quem, email] of [['sem login', null], ['login de fora do escritório', pessoas.fora]]) {
    await etapa(`segurança: ${quem} não lê nem grava nada`, async () => {
      const c = await cliente(email);
      for (const t of ['escritorios', 'membros', 'registros', 'lotes']) conferir(!(await c.from(t).select('*')).data?.length, `leu a tabela ${t}`);
      conferir((await c.rpc('ler_mudancas', { p_escritorio: escritorio, p_desde: 0 })).error, 'ler_mudancas respondeu');
      conferir((await c.rpc('gravar_lote', { p_escritorio: escritorio, p_lote: randomUUID(), p_base: 0, p_gravar: [], p_apagar: [] })).error, 'gravar_lote respondeu');
      if (email) conferir((await c.from('membros').insert({ escritorio_id: escritorio, usuario_id: (await c.auth.getUser()).data.user.id })).error, 'conseguiu se pôr no escritório');
      conferir((await c.storage.from('arquivos').upload(`${escritorio}/invasor`, new Blob(['x']))).error, 'enviou arquivo');
      conferir(!(await c.storage.from('arquivos').list(escritorio)).data?.length, 'listou arquivos');
    });
  }
  await etapa('segurança: membro só grava pelo caminho certo', async () => {
    const c = await cliente(pessoas.a);
    conferir((await c.from('registros').select('id')).data.length > 0, 'membro devia ler');
    conferir((await c.from('registros').update({ dados: {} }).eq('escritorio_id', escritorio)).error, 'alterou a tabela direto');
    conferir((await c.from('registros').delete().eq('escritorio_id', escritorio)).error, 'apagou a tabela direto');
    conferir((await c.from('lotes').select('*')).error, 'leu o histórico');
    conferir((await c.storage.from('arquivos').upload(`${randomUUID()}/x`, new Blob(['x']))).error, 'enviou arquivo para outro escritório');
  });
  await etapa('visita diária responde sem login e sem dado nenhum', async () => {
    conferir((await (await cliente(null)).rpc('acordado')).data === true, 'acordado não respondeu');
  });

  await etapa('trocar a senha e sair', async () => {
    await pb.evaluate(() => (location.hash = '#/ajustes'));
    await pb.getByLabel('Nova senha').fill(`${senha}-nova`);
    await pb.getByRole('button', { name: 'Trocar a senha' }).click();
    await pb.getByText('Senha trocada').waitFor();
    if (process.env.CAPTURAS) await pb.screenshot({ path: `${process.env.CAPTURAS}/ajustes.png`, fullPage: true });
    await pb.getByRole('button', { name: 'Sair da conta' }).click();
    await pb.getByText('Entre no escritório.').waitFor();
    conferir(!(await pb.locator('.marca__nome').count()), 'o sistema continuou na tela depois de sair');
  });
  conferir(!errosNaPagina.length, `erro na página: ${errosNaPagina.join(' | ')}`);
} catch (e) {
  falhas++;
  console.log(`FALHOU ${e.message}`);
} finally {
  await navegador?.close();
  servidor?.parar();
  // arquivo que tenha sobrado sai pela API (apagar direto na tabela deixaria o conteúdo órfão)
  const sobras = (await banco.query("select name from storage.objects where bucket_id = 'arquivos' and name like $1", [`${escritorio}/%`])).rows.map((r) => r.name);
  if (sobras.length) {
    const c = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_CHAVE, { auth: { persistSession: false } });
    await c.auth.signInWithPassword({ email: pessoas.a, password: senha });
    await c.storage.from('arquivos').remove(sobras);
  }
  await banco.query('delete from public.escritorios where id = $1', [escritorio]);
  await banco.query('delete from auth.users where email = any($1)', [Object.values(pessoas)]);
  const resta = (await banco.query("select (select count(*)::int from public.registros where escritorio_id = $1) + (select count(*)::int from auth.users where email like $2) + (select count(*)::int from storage.objects where name like $3) as n", [escritorio, `teste-%-${marca}@example.com`, `${escritorio}/%`])).rows[0].n;
  console.log(resta ? `ATENÇÃO: sobraram ${resta} itens do teste no servidor.` : 'Dados de teste apagados do servidor.');
  await banco.end();
}
console.log(falhas ? `${falhas} etapa(s) falharam.` : 'Versão online ok.');
process.exitCode = falhas ? 1 : 0;
