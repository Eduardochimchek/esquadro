// Libera ou tira o acesso de alguém ao escritório na versão online. O login (e-mail e senha) é criado
// antes, no painel do Supabase: Authentication, Users, Add user, com "Auto Confirm User" marcado.
//   npm run acesso -- listar
//   npm run acesso -- liberar email@exemplo.com "Nome da pessoa" ["Nome do escritório"]
//   npm run acesso -- tirar email@exemplo.com
import { conectar } from './banco.mjs';

const [acao, email, nome, escritorio = 'Escritório'] = process.argv.slice(2);
const c = await conectar();
try {
  if (acao === 'listar') {
    const { rows } = await c.query('select e.nome as escritorio, m.nome, u.email from public.membros m join public.escritorios e on e.id = m.escritorio_id join auth.users u on u.id = m.usuario_id order by 1, 2');
    console.table(rows);
  } else if ((acao === 'liberar' || acao === 'tirar') && email) {
    const u = (await c.query('select id from auth.users where lower(email) = lower($1)', [email])).rows[0];
    if (!u) throw new Error(`Não existe login com o e-mail ${email}. Crie no painel do Supabase primeiro.`);
    if (acao === 'tirar') {
      await c.query('delete from public.membros where usuario_id = $1', [u.id]);
      console.log(`${email} não entra mais no escritório.`);
    } else {
      const todos = (await c.query('select id, nome from public.escritorios order by criado_em')).rows;
      if (todos.length > 1) throw new Error('Há mais de um escritório neste banco; este comando é para um só.');
      const e = todos[0] ?? (await c.query('insert into public.escritorios (nome) values ($1) returning id, nome', [escritorio])).rows[0];
      await c.query('insert into public.membros (escritorio_id, usuario_id, nome) values ($1, $2, $3) on conflict (escritorio_id, usuario_id) do update set nome = excluded.nome', [e.id, u.id, nome ?? '']);
      console.log(`${email} liberado em ${e.nome}.`);
    }
  } else {
    console.log('Uso: npm run acesso -- listar | liberar <email> "<nome>" | tirar <email>');
    process.exitCode = 1;
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await c.end();
}
