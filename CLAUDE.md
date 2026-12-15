# CLAUDE.md do Esquadro

Guia para quem for evoluir este repositório (Claude Code ou pessoa). Leia antes de mexer e mantenha atualizado.

## O que é

Sistema de **administração de aluguéis** para um escritório pequeno (imobiliária de um administrador só). Dono do pedido: **Reginaldo Jeronimo** (sem acento), que vai administrar os imóveis de um cliente. Mantido pelo filho dele. É **separado do Prumo** (`../prumo`): não mexa no Prumo por causa deste projeto.

Estado: duas versões do mesmo código. A **demonstração** (build normal) guarda tudo no navegador e começa com o banco **zerado**. A **online** (`--mode online`) tem login e dados no Supabase: leia `docs/ONLINE.md` antes de mexer.

## Comandos

```bash
npm run dev          # http://localhost:5174
npm run typecheck
npm test             # vitest
npm run build
npm run smoke        # ponta a ponta no navegador (precisa de build)
npm run bateria      # o sistema inteiro pela tela, do banco zerado: cadastros, fotos, pagamento, repasse, cópia, planilha com erros, celular
npm run carga        # planilha grande (250 contratos, ~1.600 pagamentos): tempo da importação e de cada tela, no computador e no celular lento
npm run acessibilidade # axe-core (WCAG 2.1 AA) em todas as telas e diálogos, claro/escuro, computador/celular; falha com problema grave
npm run screenshots  # capturas desktop/celular, claro/escuro; acusa rolagem lateral e erro no console
npm run modelo       # gera public/modelo-planilha-esquadro.xlsx (Python + openpyxl); --downloads copia para Downloads
npm run guia         # gera docs/como-preencher-a-planilha.pdf e .png; --downloads copia para Downloads
npm run build:online # versão com login e servidor, em dist-online (precisa de .env.online.local)
npm run online       # versão online de ponta a ponta no Supabase de verdade: dois aparelhos, conflito, queda de internet, segurança; apaga o que criou
npm run banco        # aplica as migrações de supabase/migrations que faltam
npm run acesso       # listar, liberar ou tirar o acesso de alguém
npm run verificar    # typecheck + test + build + smoke + bateria + acessibilidade (antes de cada commit; o CI roda o mesmo e só publica se passar)
```

No Windows, rode o vitest pelo PowerShell. Não use `npm ci` com um `vite preview` aberto (trava arquivos).

## Regras (obrigatórias)

### Idioma e texto
- Interface, docs, commits e identificadores em português do Brasil.
- **Nunca use travessão (—)**. Use vírgula, dois-pontos, ponto ou parênteses; campo vazio é `-`.
- Texto de gente para gente ("Recebi", "Vence hoje", "Falta digitalizar o contrato"), sem jargão.
- Nada de dados reais em código, testes ou exemplos: nomes, CPFs e endereços do `exemplo.ts` são inventados.

### Domínio (detalhes e fontes em docs/DOMINIO.md)
- **Dinheiro em centavos inteiros**; formate só na borda com `moeda()`.
- **Percentual em centésimos de ponto**: 10% = 1000, 1% = 100 (`Pct`). Use `aplicarPct`, `pctTexto`, `parsePct`.
- **Datas de negócio `YYYY-MM-DD`**, mês de referência `YYYY-MM`. Use `lib/dates.ts`; nunca `new Date('2026-11-09')`.
- **CNPJ pode ser alfanumérico** (`normalizarDocumento`, `documentoValido`). Mostre CPF em lista com `documentoProtegido`.
- **Parcelas são derivadas** do contrato (`parcelasDoContrato`, `montarParcela`); só gravamos fatos: contrato, pagamento, reajuste, avulso, repasse, documento. Status (`pago`, `atrasado`, `hoje`, `parcial`, `aberto`) e alertas são derivados, nunca gravados.
- **Aluguéis acertados antes do sistema** (`Contrato.emDiaAte`, mês): parcelas até ele não aparecem como atraso, cobrança nem repasse (a não ser que tenham pagamento lançado). Contrato novo pela tela com início no passado **tem de responder** até quando está em dia (ou "cobrar desde o 1º"). Na planilha, coluna "Aluguéis pagos até" (aceita "Nenhum"); em branco, vale o mês antes do 1º pagamento da aba Pagamentos ou, sem pagamento, o mês passado, com aviso. A exportação escreve "Nenhum" quando não há, para a ida e volta não mudar os atrasos.
- **Pagamento importado e repasse**: coluna "Já repassado ao dono" na aba Pagamentos. Sim (ou em branco e de mês passado) vira `Repasse` com obs "Repassado antes do sistema (planilha)" no valor pendente da parcela; não repassa duas vezes ao subir de novo. Sem isso, todo o histórico apareceria como devido ao proprietário.
- Primeiro vencimento padrão: mês seguinte ao início, no dia do vencimento (dia 31 vira o último dia do mês).
- Contrato depois do fim do prazo **continua** (prazo indeterminado) até ser encerrado.
- Atraso: multa uma vez (padrão 10%) + juros ao mês pró-rata por dia (padrão 1%), sobre o valor em aberto da parcela (`encargosDeAtraso`). Na baixa, o usuário pode tirar ou ajustar. Depois de pagamento parcial em atraso, a multa já paga é descontada e os juros contam do último pagamento que já levou juros (passe a parcela inteira para `encargosDeAtraso`).
- **Condomínio e IPTU têm histórico** (`Encargo.aPartirDe`/`ate`): mudar com aluguel já pago vale deste mês em diante, ou do mês seguinte ao último aluguel pago (`mesDaMudanca` + `mesclarEncargos`, em `salvarContrato` e na planilha). Na planilha, a coluna é a soma do tipo (`tipoDeEncargo`, `encargoDoTipo`: nome começa com "Condomínio" ou "IPTU"). Use `encargosDoMes(c, ref)` para um mês e `encargosVigentes(c)` para mostrar hoje; nunca `c.encargos` direto.
- **Taxa gravada no repasse** (`Repasse.taxaPct`): mudar a taxa do dono ou do contrato depois não reabre mês já repassado nem muda informe antigo. Repasse de banco antigo (versão 1) ganha a taxa em vigor na migração (`store.normalizar`). Todo repasse novo grava `taxaPct` (tela e planilha).
- Editar o início de um contrato não pode deixar pagamento antes do 1º vencimento (`salvarContrato` recusa).
- Reajuste anual no aniversário do contrato; `reajusteBase` guarda o último reajuste feito antes de o contrato entrar no sistema.
- **Taxa de administração** (regra provisória, confirmar com o Reginaldo): incide sobre aluguel + multa + juros recebidos; condomínio, IPTU e cobranças avulsas positivas passam inteiros ao proprietário.
- **Dono que aluga direto** (`Empresa.imoveisProprios`, em Ajustes e nas boas-vindas): taxa 0, nada pendente de repasse, some a tela Repasses, e recibo e informe saem no nome do proprietário (`emissor()`; use sempre ele em documento novo, nunca `db.empresa` direto). Mês já repassado antes mantém a taxa da época.
- Um imóvel não pode ter dois contratos ativos ao mesmo tempo (`validarContrato`).
- **Informe de rendimentos** (`data/informe.ts`, tela `/informe/:pessoaId/:ano`, `?como=inquilino` para o do inquilino, `/informe/proprietarios/:ano` para todos): regime de caixa (cada valor no mês em que o inquilino pagou). Cada parcela é dividida como no repasse (aluguel com multa e juros, encargos que passam direto, taxa) e espalhada pelos pagamentos dela na proporção do valor, com arredondamento acumulado. Até maio abre o ano anterior (`anoDoInforme`). IR retido de inquilino PJ ainda não é guardado; o informe avisa.
- Toda escrita passa por `src/data/actions.ts` (valida, grava com `atualizar()`, registra atividade). Componentes não alteram o banco.
- Leituras derivadas em `src/data/selectors.ts`, puras. O índice dos seletores é guardado por **identidade** do objeto do banco (WeakMap): nunca mute o banco no lugar.
- Mudou o formato do banco? Incremente `VERSAO_BANCO` e trate em `normalizar()`.
- Arquivos (contratos, fotos) vão para o IndexedDB (`data/arquivos.ts`) com o id do `Documento`. Fotos são reduzidas antes (`lib/imagem.ts`).
- Dados de exemplo (`data/exemplo.ts`): determinísticos e relativos a hoje (gerador com semente; nada de `Math.random`).

### Planilha
- `src/planilha/modelo.json` é a fonte única: gera a planilha (`scripts/gerar-modelo.py`), o guia (`scripts/guia-planilha.mjs`), o importador e o exportador. Coluna nova: mude o JSON, rode `npm run modelo` e `npm run guia`, e cubra no teste de ida e volta.
- Colunas são achadas pelo **título** (a ordem não importa). Linhas de dica e EXEMPLO são ignoradas.
- Reimportar atualiza em vez de duplicar (casa pelo CPF/CNPJ e pelo código). Erro numa linha deixa só ela de fora; aviso entra.
- **Célula em branco num contrato que já existe mantém o valor do sistema** (a planilha pode ser antiga). A planilha encerra contrato, mas não reabre o encerrado no sistema. "Aluguel atual" diferente sem o inicial vira reajuste (do "Último reajuste" ou deste mês), nunca reescreve meses pagos.
- Pagamentos: cada pagamento do sistema casa com uma linha só (duas linhas iguais são dois pagamentos); mesmo contrato, mês e dia com outro valor é correção. Mês antes do 1º vencimento é erro. "Já repassado = Sim" repassa só a parte líquida daquele pagamento. A exportação marca Sim por pagamento, do mais antigo, até o valor já repassado.
- **Tipo do imóvel em branco**: sai do começo do nome curto (`lib/imovel.ts`: "KITINETE - 001" é Kitnet), com aviso; sem pista, "Casa". Subir de novo conserta imóvel que tinha entrado como "Casa". A etiqueta do quadro destaca o número da unidade (complemento, senão nome curto, senão o código próprio, que não seja IMO-) e, sem ele, o da porta; embaixo vai o nome que a pessoa deu ("PADARIA") e, sem nome próprio, a rua; com unidade, o número do prédio não aparece na etiqueta (pedido do cliente). O nome pode trazer antes quem usa o imóvel ("PADARIA - SALA COML 001").
- Linha de pagamento só com contrato e mês (deixada pronta para depois) não é erro: vira um aviso só, "ainda não pago".
- Percentuais da planilha fora do razoável (multa > 100%, juros > 10%, taxa > 100%) deixam a linha de fora; valor em texto "1.850" é mil oitocentos e cinquenta (`parseMoeda`).
- **Código igual não basta**: a tela também numera PRO-001, IMO-001, CON-001, igual ao modelo em branco. Só atualiza pelo código se for o mesmo cadastro (pessoa: mesmo nome, sem CPF diferente; imóvel: mesmo nome curto ou mesmo endereço; contrato: mesmo imóvel e inquilino). Se não for, entra como novo com o próximo código livre e um aviso. Quem aponta para uma linha que ficou de fora por erro recebe erro, nunca cai no cadastro antigo de mesmo código.
- Leitura e escrita de .xlsx sem biblioteca (`lib/zip.ts`, `lib/xlsx.ts`).

### Segurança e privacidade
- Nada de `innerHTML`, `dangerouslySetInnerHTML`, `eval`, script inline ou CDN (a CSP do build bloqueia). Domínio externo novo: `connect-src` em `vite.config.ts`.
- **Versão online**: tabela nova nasce com RLS e sem permissão para `anon`/`authenticated` (o Supabase dá tudo por padrão: revogue); escrita só por `gravar_lote`. Coleção nova no `Database` entra em `COLECOES` (`nuvem/registros.ts`) e no `check` da tabela `registros`. Mexeu em `src/nuvem`, `store.ts`, `arquivos.ts` ou no banco: rode `npm run online`.
- A demonstração só conversa com BrasilAPI (CEP, CNPJ) e Banco Central (índices); a online, também com o Supabase. WhatsApp é só link `wa.me` aberto pelo usuário.
- Dados pessoais (CPF, RG, renda, documentos) ficam só no navegador (demonstração) ou no servidor do escritório (online), nunca no git. Exclusão de pessoa não apaga contrato (histórico).

### Design (docs/DESIGN.md)
- Tokens em `src/styles/tokens.css`; nada de cor solta em componente. Tema escuro tem de funcionar.
- Cor é informação: vermelho = atraso/erro, âmbar = atenção, verde-veneziana = marca/ação, manilha = só etiquetas de chave e destaque de planilha. Status sempre com rótulo (carimbo).
- Fonte única: Archivo (larguras condensadas para títulos e números grandes). Sem Inter, sem gradiente, sem glassmorphism, sem grade de cartões ícone+título+texto, sem emoji, sem biblioteca de ícones (use `components/Icone.tsx`), sem Tailwind.
- **Contraste**: texto pequeno precisa de 4,5:1 (o `npm run acessibilidade` confere). Tela nova ou diálogo novo entra na lista do `scripts/acessibilidade.mjs`.
- **Celular obrigatório**: confira em 390 px (o `npm run screenshots` acusa rolagem lateral). Diálogos usam `components/Camada.tsx` e viram folha de baixo no celular.
- A skill `frontend-design` (Anthropic, Apache 2.0) está em `.claude/skills/`. Auditor opcional: `DO_NOT_TRACK=1 npx impeccable detect http://localhost:PORTA/`.

### Qualidade e git
- `npm run verificar` verde antes de commitar.
- **Mudou qualquer coisa no front (tela, CSS, texto da interface, componente)? Atualize os prints do README no mesmo commit**: rode `npm run build && npm run screenshots`, olhe as imagens (desktop e celular, claro e escuro) e commite as capturas que o README usa. Tela nova ou mudança grande: acrescente a captura no README e libere o arquivo no `.gitignore` (lista `!docs/screenshots/...`). Captura que precisar de dado (foto, documento) entra no roteiro de `scripts/screenshots.mjs`, nunca com dado real.
- Lógica nova em `src/lib`, `src/data` ou `src/planilha` ganha teste. Fluxo novo importante ganha etapa no `scripts/bateria.mjs` (datas relativas a hoje; serviço de fora, como CEP e Banco Central, vai em `etapaDaInternet`, que só avisa).
- Os testes no navegador sobem o `vite preview` por `scripts/servidor.mjs` (node direto, sem npx, para não deixar servidor órfão) e usam o Edge ou o Chrome da máquina (`ESQUADRO_BROWSER=chrome` força um).
- Commits pequenos, em português, no imperativo.
- Repositório: [github.com/Eduardochimchek/esquadro](https://github.com/Eduardochimchek/esquadro). Push na `main` publica a demonstração no GitHub Pages ([eduardochimchek.github.io/esquadro](https://eduardochimchek.github.io/esquadro/)) depois do CI; não quebre a demonstração.

## Mapa do código

| Onde | O quê |
|---|---|
| `src/data/types.ts` | Modelo de domínio |
| `src/data/store.ts` | Banco no localStorage, `useDb()` |
| `src/data/arquivos.ts` | Arquivos no IndexedDB, `useArquivoUrl()` |
| `src/data/actions.ts` | Escritas (casos de uso) e trilha de atividade |
| `src/data/selectors.ts` | Parcelas, status, situação de contrato e imóvel, reajuste, repasse, resumo do mês, alertas |
| `src/data/backup.ts` | Cópia de segurança com arquivos |
| `src/data/informe.ts` | Informe de rendimentos anual (proprietário e inquilino) |
| `src/data/exemplo.ts` | Dados de exemplo |
| `src/nuvem/` | Versão online: login (`Portao`), conversa com o Supabase (`cliente`), sincronização (`sincronizador`, `registros`) |
| `supabase/migrations/` | Banco da versão online: tabelas, regras de acesso, `gravar_lote`, `ler_mudancas` |
| `src/planilha/` | Modelo, importação e exportação da planilha |
| `src/services/indices.ts` | IGP-M, IPCA, INPC acumulados em 12 meses (Banco Central, SGS) |
| `src/lib/cobranca.ts` | Mensagens e links do WhatsApp |
| `src/lib/pix.ts` | PIX copia e cola (BR Code + CRC16) e leitura da chave como foi digitada (`chavePix`: celular vira +55, CPF/CNPJ só números) |
| `src/components/QuadroChaves.tsx` | O quadro de chaves (uma etiqueta por imóvel) |
| `src/components/Galeria.tsx` | Carrossel de fotos do imóvel |
| `src/components/Pasta.tsx` | Pasta de documentos (inquilino, contrato, imóvel) |
| `src/components/Acoes.tsx` | Central de diálogos (`abrir({ tipo })`) e `confirmar()` |
| `src/pages/` | Uma tela por rota; `Recibo`, `Demonstrativo` e `Informe` são para imprimir |

## Pendências a confirmar com o Reginaldo

1. Regra da taxa de administração (sobre o quê incide; se há taxa da primeira locação).
2. Cores e nome do produto (hoje "Esquadro", verde-veneziana e papel-manilha).
3. Se quer boleto/PIX gerado pelo sistema, régua de cobrança e um servidor (para usar em mais de um computador).
4. Regra do "Aluguéis pagos até" quando a planilha vem sem a coluna e sem pagamentos (hoje: considera pago até o mês passado e avisa). A alternativa seria cobrar tudo desde o início.
5. Prioridades da pesquisa de mercado (`docs/PESQUISA.md`): DIMOB, IPTU/condomínio, vistoria (o informe de rendimentos já foi feito).
6. Informe de rendimentos: conferir com o contador dele se o formato serve (aluguel com multa e juros, taxa, condomínio e IPTU à parte, regime de caixa).
7. Saída no meio do mês: hoje os dias depois do último vencimento não são cobrados (aluguel proporcional na rescisão ainda não existe).
8. Vencimento em fim de semana ou feriado: hoje pagar no dia útil seguinte cobra multa e juros. Muitos contratos dão o dia útil seguinte sem multa.
9. Troca de dono do imóvel: o informe de rendimentos usa o dono atual para todo o histórico. Imóvel com mais de um dono (percentual de cada um) ainda não existe (a DIMOB vai precisar).
10. Cobranças avulsas (IPTU atrasado, conserto descontado) ainda não vão para a planilha: a ida e volta perde esses lançamentos.
