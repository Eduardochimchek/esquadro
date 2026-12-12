# Pesquisa: obrigações da imobiliária e o que o mercado oferece

Levantamento de dezembro de 2026, para decidir o que entra depois no Esquadro. Fatos legais com fonte; o que não deu para confirmar está marcado. Antes de implementar algo fiscal, confira na fonte oficial (prazos e tabelas mudam).

## Obrigações (fim de ano e época do IR)

### DIMOB (Declaração de Informações sobre Atividades Imobiliárias)

- **Quem entrega:** pessoa jurídica que intermedeia ou administra aluguel de imóveis (IN RFB 1.115/2010, art. 1º). A matriz entrega por todas as filiais. Fontes: [IN 1.115/2010](https://www.normaslegais.com.br/legislacao/inrfb1115_2010.htm), [gov.br](https://www.gov.br/pt-br/servicos/declarar-atividades-imobiliarias).
- **Prazo:** último dia útil de fevereiro do ano seguinte. Para o ano de 2026, pela conta, 26/02/2027 (conferir na agenda da Receita).
- **Multas (IN RFB 2.218/2024):** atraso, R$ 1.500 por mês (R$ 500 em início de atividade); dado inexato ou omitido, 3% do valor das transações (mínimo R$ 100).
- **Como:** programa da Receita ([PGD DIMOB](https://www.gov.br/receitafederal/pt-br/centrais-de-conteudo/download/pgd/dimob)), transmitido pelo Receitanet. O programa importa um arquivo texto de largura fixa. O registro de locação (R02) leva, por contrato: CPF/CNPJ e nome do locador e do locatário, número e data do contrato e, **para cada mês do ano**, valor do aluguel, comissão (taxa de administração) e imposto retido; mais tipo, endereço, CEP, código do município (tabela da Receita, não IBGE) e UF. Leiaute reproduzido [aqui](https://documentacao.senior.com.br/goup/5.10.4/menu_controladoria/f661oim-leiaute-dimob.htm).
- **Não confirmado:** leiaute oficial do cabeçalho, códigos de tipo de imóvel, se o aluguel é bruto.
- **Atenção:** imóvel com mais de um dono: uma linha por locador, com a parte de cada um ([relato](https://www.contabeis.com.br/forum/tributos-federais/333907/receita-x-dimob-na-locacao-de-imoveis-proprios/)).

### Informe de rendimentos

- Nenhuma norma obriga a imobiliária a entregar ao proprietário, mas todas entregam, e a Receita cruza a declaração dele com a DIMOB.
- Inquilino pessoa jurídica: a obrigação é dele (retenção, EFD-Reinf R-4010; a DIRF acabou para fatos desde jan/2025) ([fonte](https://www.guiatrabalhista.com.br/noticias/comprovantes-rendimentos-fim-da-dirf.htm)).
- Inquilino pessoa física declara o aluguel pago (ficha Pagamentos efetuados, código 70): também gosta de receber um informe.

### Carnê-leão e IRRF do proprietário

- Inquilino pessoa física: o proprietário recolhe o carnê-leão todo mês. Não entram na base, se pagos pelo locador: IPTU, condomínio e **taxa de administração** ([Lei 7.739/1989, art. 14](https://www.planalto.gov.br/ccivil_03/leis/l7739.htm)).
- Inquilino pessoa jurídica: a empresa retém o IR pela tabela progressiva (código 3208), com as mesmas exclusões. O sistema precisaria guardar o IR retido por mês.
- Redução da [Lei 15.270/2025](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2025/lei/L15270.htm) desde 01/01/2026 (zera o imposto até R$ 5.000 por mês). Tabelas: [Receita](https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/tabelas).

### Reforma tributária (IBS/CBS), resumo

- Proprietário pessoa física só paga com **4 ou mais imóveis alugados e** receita de aluguel acima de cerca de R$ 240 mil no ano (LC 214/2025, art. 251). Locação tem redução de 70%; residencial tem redutor social por imóvel. Contrato antigo pode optar por 3,65% sobre a receita. 2027: CBS no lugar de PIS/Cofins. Fonte: [cartilha da Receita](https://www.gov.br/receitafederal/pt-br/acesso-a-informacao/acoes-e-programas/reforma-tributaria-do-consumo/cartilhas/cartilha_receita_federal_locacao_imoveis.pdf/).
- Não confirmado: redução sobre a taxa de administração; cronograma do split payment para aluguel.

## O que os sistemas do mercado oferecem

Consultados: [Superlógica](https://www.superlogica.com/imobiliarias/), [Jetimob](https://www.jetimob.com/sistema-gestao-alugueis-imoveis), [Alugo](https://usealugo.com.br/), [ImobiBrasil](https://www.imobibrasil.com.br/blog/melhor-sistema-de-gestao-de-aluguel-locacao-2026/), Imobzi, Kenlo.

- **Em quase todos:** régua de cobrança, boleto/PIX com baixa automática, repasse com extrato do proprietário, reajuste automático, **DIMOB**, portal do proprietário e do inquilino, assinatura eletrônica, painel de inadimplência e garantias a vencer.
- **Com frequência:** vistoria com fotos e laudo, quadro de chaves, informe de rendimentos, acordo de dívida, aviso ao fiador, chamados de manutenção, NFS-e da taxa, importação por planilha.
- **Queixa mais comum de proprietário:** atraso no repasse e falta de extrato ([exemplo](https://www.reclameaqui.com.br/jba-imoveis/proprietaria-de-imovel-reclama-de-descaso-falta-de-atencao-e-falta-de-transparencia-em-repasses-de-aluguel-pela-imobiliaria-jb-e_7ri0r-95xgGooEOv/)). Transparência para o proprietário é o que mais pesa.

## Prioridades sugeridas para o Esquadro (sem servidor)

1. **Informe de rendimentos anual** por proprietário (e por inquilino): aluguel mês a mês, taxa, IPTU e condomínio, IR retido. Baixa complexidade, os dados já existem. Uso: fevereiro e março. **Feito em dez/2026** (falta o IR retido, que depende de guardar o valor por mês).
2. **DIMOB:** exportar o arquivo para o programa da Receita. Exige cadastrar desde já: número e data do contrato, tipo e município do imóvel, IR retido, coproprietários com percentual.
3. **IPTU, condomínio e despesas do imóvel** (quem paga, parcelas, desconto no repasse).
4. **Régua de cobrança** local (quem cobrar hoje, aviso ao fiador, acordo) e **PIX copia e cola** no recibo e na mensagem.
5. **IR por contrato:** estimativa do carnê-leão e IR retido de inquilino pessoa jurídica.
6. **Vistoria** de entrada e saída com fotos e laudo.
7. **Acerto de rescisão** (proporcional, multa, débitos da vistoria, caução corrigida pela poupança, art. 38 §2º da Lei 8.245).
8. **Documentos a partir de modelo** (contrato, aditivo, notificação, termo de vistoria).
9. **Chaves e chamados de manutenção.**
10. Dependem de servidor ou banco (por último): boleto registrado, conciliação, PIX automático, portal, assinatura eletrônica, NFS-e, envio automático.
