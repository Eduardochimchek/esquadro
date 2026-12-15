# Versão online

O mesmo sistema, com login e dados no servidor, para o escritório usar em mais de um aparelho. Sem os dois valores do servidor (a demonstração), tudo continua só no navegador.

## Como funciona

- `npm run build:online` monta em `dist-online` com `vite --mode online`, usando `VITE_SUPABASE_URL` e `VITE_SUPABASE_CHAVE`.
- `src/nuvem/Portao.tsx` pede o login, abre o escritório e só então mostra o sistema. Nada do cadastro fica gravado no navegador.
- Cada item do banco (`Database`) é um registro na tabela `registros` (coleção + id). `src/nuvem/sincronizador.ts` compara antes e depois de cada escrita e manda só a diferença, em lotes, pela função `gravar_lote`: tudo ou nada, e só se ninguém gravou no meio.
- Duas pessoas ao mesmo tempo: se mexeram em coisas diferentes, entram as duas. Se foi na mesma coisa (mesmo contrato, mesmo imóvel, mesmo CPF), vale a primeira e a segunda pessoa é avisada.
- Sem internet: a tela avisa, guarda na memória e manda quando a conexão volta. Fechar a página antes disso perde essas mudanças (o navegador pergunta).
- A cada 15 segundos, e ao voltar para a aba, busca o que os outros mudaram.
- Arquivos ficam no balde privado `arquivos`, numa pasta por escritório. Só são apagados depois que o cadastro sem eles chegou ao servidor.
- `lotes` guarda por 90 dias quem gravou e como era antes, para recuperar engano pelo painel.

## Segurança

- Quem não é membro não lê nem grava nada (RLS), e nem o membro escreve direto nas tabelas. `npm run online` confere isso no servidor de verdade.
- A chave *publishable* é pública e vai dentro do site. A senha do banco e a chave *secret* nunca: a senha fica só em `.env.local`, fora do git.
- No painel, deixe desligado **Authentication, Sign In / Providers, Allow new users to sign up**.

## Arquivos de ambiente (fora do git)

`.env.local` (scripts desta máquina): `BANCO_HOST`, `BANCO_PORTA`, `BANCO_USUARIO`, `BANCO_SENHA`.
`.env.online.local` (opcional, troca os valores de `.env.online` nesta máquina): `VITE_SUPABASE_URL`, `VITE_SUPABASE_CHAVE`.

## Publicação

O Cloudflare monta a cada push na `main`: comando de montagem `npm run build:online`, publicação `npx wrangler deploy`. A pasta vem do `wrangler.jsonc` e os dois valores públicos, de `.env.online`.

## Tarefas

| Para | Como |
|---|---|
| Mudar o banco | Arquivo novo em `supabase/migrations/` (nunca edite um já aplicado) e `npm run banco` |
| Dar acesso | Painel do Supabase: Authentication, Users, Add user, com "Auto Confirm User". Depois `npm run acesso -- liberar email@exemplo.com "Nome"` |
| Tirar acesso | `npm run acesso -- tirar email@exemplo.com` |
| Senha esquecida | O plano grátis não manda e-mail para fora da equipe: apague o login, crie outro e libere de novo. Quem lembra a senha troca em Ajustes |
| Testar tudo | `npm run online` (cria um escritório de teste, confere e apaga) |

## Plano grátis

Pausa depois de uma semana sem uso e não tem cópia automática. A cópia de segurança em Ajustes continua sendo a garantia: toda semana.
