# Planilha de cadastro

Para quem prefere começar no Excel: preenche no seu tempo e depois sobe o arquivo no sistema, sem digitar de novo.

- Modelo: `public/modelo-planilha-esquadro.xlsx` (também na tela Planilha, botão "Baixar modelo").
- Guia para quem preenche: [como-preencher-a-planilha.pdf](como-preencher-a-planilha.pdf) e o resumo em imagem [como-preencher-a-planilha.png](como-preencher-a-planilha.png) (bom para mandar pelo WhatsApp).

## Abas

| Aba | Código | Uma linha é |
|---|---|---|
| Leia-me | | Instruções |
| Proprietários | PRO-001 | Dono de imóvel, com conta para repasse e taxa de administração |
| Imóveis | IMO-001 | Imóvel, com o código do proprietário |
| Inquilinos | INQ-001 | Quem aluga (pessoa física ou empresa) |
| Fiadores | FIA-001 | Fiador, com o imóvel dado em garantia |
| Contratos | CON-001 | Imóvel + inquilino + fiador, prazo, aluguel atual, dia de vencimento, índice, garantia, multa e juros |
| Pagamentos | | Aluguel já pago (opcional), pelo código do contrato e o mês |

Cada informação numa coluna (rua, número, complemento, bairro, cidade, UF, CEP separados; CPF, RG e telefone separados). A linha 1 tem os títulos (verde = obrigatório, amarelo = se tiver, cinza = preenche sozinho), a linha 2 a dica e a linha 3 um exemplo; os dados começam na linha 4. Listas (UF, estado civil, índice, garantia, forma de pagamento) vêm com setinha.

## Como o sistema lê

1. Acha cada aba pelo nome e cada coluna pelo **título** (a ordem das colunas não importa).
2. Ignora a linha de dica, a de EXEMPLO e linhas que só têm o código pré-preenchido. Linha começada e não terminada (com CPF mas sem nome, por exemplo) não some calada: vira erro "falta preencher".
3. Converte datas (do Excel ou escritas como 05/03/2026), mês (04/2026, abr/2026), dinheiro (1.850,00), percentual (10% ou 10) e CPF/CNPJ (com ou sem pontos; completa zeros à esquerda que o Excel come).
4. Liga as abas pelos códigos (também aceita CPF ou nome no lugar do código da pessoa, e o apelido no lugar do código do imóvel).
5. Mostra o resultado antes de gravar: novos, atualizados, linhas com erro (ficam de fora) e avisos (entram).
6. Ao subir de novo, **atualiza** quem já existe (pelo CPF/CNPJ ou pelo código) em vez de duplicar.
7. Código igual a um cadastro feito pela tela, mas de outra pessoa, imóvel ou contrato (a tela também numera PRO-001, IMO-001...): **não sobrescreve**. Entra como cadastro novo com o próximo código livre e aparece um aviso dizendo qual código ficou.
8. Linha que aponta para outra que ficou de fora por erro (pagamento de um contrato com data errada, por exemplo) também fica de fora, com a explicação. Corrija e suba de novo: o que já entrou não duplica.
9. Pagamento antigo já foi repassado ao proprietário fora do sistema: coluna "Já repassado ao dono" (Sim/Não). Em branco, vale Sim para pagamento de mês passado e Não para o deste mês, com aviso. O que é Sim entra como repasse registrado ("Repassado antes do sistema"), para não aparecer como dívida com o dono. A exportação escreve Sim quando não falta repassar nada daquele mês.

Contrato com "aluguel no início" diferente do "aluguel atual" ganha um reajuste registrado no mês do "último reajuste".

## Exportar

A tela Planilha baixa o cadastro inteiro no mesmo formato. Serve de cópia, para mandar a alguém ou para corrigir em lote no Excel e subir de volta. O teste `planilha com os dados de exemplo` e o `npm run smoke` garantem que a ida e volta não perde nem duplica nada.

## Mudar uma coluna

Edite `src/planilha/modelo.json`, rode `npm run modelo` e `npm run guia`, ajuste `importar.ts`/`exportar.ts` se for uma coluna nova e rode os testes.
