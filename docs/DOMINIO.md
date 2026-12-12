# Regras de locação usadas no Esquadro

Base pesquisada para o que um sistema de administração de aluguéis precisa controlar. Não é parecer jurídico: os valores padrão podem ser mudados em Ajustes e em cada contrato.

## Lei

Lei do Inquilinato, **Lei 8.245/1991** ([texto compilado no Planalto](https://planalto.gov.br/ccivil_03/leis/l8245compilado.htm)). Pontos que viraram regra no sistema:

| Assunto | Na lei | No sistema |
|---|---|---|
| Prazo | Livre; residencial de 30 meses ou mais acaba no fim do prazo sem aviso (art. 46). Vencido o prazo e o inquilino continuando, vira prazo indeterminado (art. 46 §1º, art. 47). | Prazo em meses (12 e 30 são os mais comuns). Depois do fim, o contrato **continua** com o carimbo "Sem prazo" até ser renovado ou encerrado. Aviso antes do fim (90 dias, ajustável). |
| Saída antes do prazo | O inquilino paga a multa combinada, **proporcional** ao tempo que falta (art. 4º). | Multa rescisória em número de aluguéis (padrão 3); o encerramento calcula a parte proporcional. Ver [Conjur, 2025](https://www.conjur.com.br/2025-mai-12/como-se-calcula-a-multa-devida-pelo-inquilino-em-caso-de-devolucao-antecipada-do-imovel-locado/). |
| Garantias | Só **uma** por contrato: caução, fiança, seguro-fiança ou cessão de título de capitalização (art. 37). Caução em dinheiro até 3 aluguéis (art. 38). | Um campo de garantia por contrato, com valor, detalhe e validade (avisa quando o seguro-fiança vence). |
| Reajuste | Anual (Lei 10.192/2001), pelo índice do contrato. | Aniversário do contrato; o sistema busca o acumulado de 12 meses no Banco Central e registra o valor novo a partir do mês certo. |
| Recibo | O locador deve dar recibo discriminado (art. 22, VI). | Recibo com aluguel, condomínio, IPTU, multa, juros e desconto, valor por extenso, para imprimir ou salvar em PDF. |
| Encargos | Inquilino paga despesas ordinárias de condomínio e, se combinado, IPTU (arts. 22 e 23). | "Cobrado junto todo mês": condomínio, IPTU parcelado e outras cobranças fixas; repassados sem taxa. |

## Atraso

Multa moratória de **10%** e juros de **1% ao mês** pró-rata por dia são o padrão de mercado nos contratos residenciais (o CDC limita a 2% só quando há relação de consumo, o que em geral não é o caso da locação). O sistema calcula ao registrar o pagamento e deixa tirar ou ajustar, porque na prática o administrador às vezes perdoa.

## Índices de reajuste

Buscados na API pública do Banco Central (SGS), sem chave: IGP-M (série 189), IPCA (433), INPC (188). Acumulado dos 12 meses anteriores ao aniversário. O percentual buscado vem preenchido e pode ser editado antes de gravar; negativo (deflação) também vale, e muitos contratos dizem que nesse caso o aluguel fica igual. IVAR e outros índices: digitar o percentual.

## Administração e repasse

Rotina comum de administradora ([Group Software](https://www.groupsoftware.com.br/blog/rotina-da-administracao-imobiliaria)): receber do inquilino, descontar a **taxa de administração** (em geral entre 8% e 10% do aluguel, [Group Software](https://www.groupsoftware.com.br/blog/taxa-de-administracao-imobiliaria/)) e repassar ao proprietário com um demonstrativo.

Regra adotada (a confirmar com o Reginaldo): a taxa incide sobre o que entrou de aluguel, multa e juros; condomínio, IPTU e cobranças avulsas passam inteiros. A taxa pode ser definida por proprietário e sobreposta por contrato.

## Pasta de documentos

O que costuma ir para a pasta (categorias do sistema): contrato assinado, aditivos e renovações, vistoria de entrada e de saída (com fotos), documento de identidade, comprovante de renda e de residência, documentos da garantia (apólice, matrícula do imóvel do fiador), recibos, matrícula e IPTU do imóvel, notificações. O sistema avisa quando um contrato ativo não tem o "contrato assinado" na pasta.

## Modelos consultados

- Modelo de contrato de locação residencial completo ([Jus.com.br](https://jus.com.br/peticoes/90051/modelo-contrato-de-locacao-completo)) e guia de rescisão ([Jus.com.br](https://jus.com.br/artigos/103616/como-rescindir-um-contrato-de-locacao-guia-pratico)), para os campos do contrato e da qualificação das partes (nacionalidade, estado civil, profissão, RG, CPF, endereço).
- [QuintoAndar, guias](https://www.quintoandar.com.br/guias/?p=2434760), para a visão do inquilino sobre garantias e reajuste.
- [MicroRealEstate](https://github.com/microrealestate/microrealestate) (código aberto, licença Sustainable Use): só como referência do modelo de dados (inquilino, imóvel, contrato, cobranças). Nenhum código foi copiado.
