# Esquadro

Administração de aluguéis para um escritório pequeno: quem pagou e quem está devendo, vencimento de cada aluguel, contratos com aviso de fim e de reajuste, a pasta de documentos de cada inquilino, fotos dos imóveis e o repasse aos proprietários.

Feito para o Reginaldo administrar os imóveis de um cliente. Projeto separado do Prumo (reaproveita algumas peças dele: datas, dinheiro, CPF/CNPJ, PIX, diálogos).

**Demonstração:** [eduardochimchek.github.io/esquadro](https://eduardochimchek.github.io/esquadro/). Na primeira tela, escolha "Ver com dados de exemplo" (inventados). Tudo fica só no seu navegador.

![Início: placar do mês, o que fazer e o quadro de chaves](docs/screenshots/inicio-desktop-tela.png)

## O que faz

- **Início**: recebido no mês, em atraso, a repassar e imóveis alugados; a lista do que fazer hoje (cobrar, contrato terminando, reajuste chegando, garantia vencendo, contrato sem digitalizar) e o **quadro de chaves**, com uma etiqueta por imóvel.
- **Aluguéis**: mês a mês, quem pagou, quem deve e o que vence. Registro de pagamento com multa e juros calculados pelos dias de atraso, pagamento parcial, desconto, recibo para imprimir e cobrança pelo WhatsApp com PIX copia e cola já com o valor do dia (só abre a conversa; nada sai sozinho).
- **Contratos**: prazo (ex.: 12 ou 30 meses) com régua de tempo, aviso antes de terminar (90 dias, ajustável), prazo indeterminado depois do fim, reajuste anual com o índice buscado no Banco Central (IGP-M, IPCA, INPC), renovação, encerramento com multa proporcional (art. 4º da Lei 8.245).
- **Imóveis**: cadastro completo, carrossel de fotos (a primeira é a capa) e documentos do imóvel (matrícula, IPTU).
- **Pessoas**: proprietários, inquilinos e fiadores. Cada inquilino tem **a sua pasta** com os documentos digitalizados (PDF ou foto tirada pelo celular), junto com os documentos dos contratos dele.
- **Repasses**: o que entrou menos a taxa de administração, por proprietário, e o demonstrativo mensal para imprimir.
- **Informe de rendimentos** do ano para o imposto de renda: o do proprietário (aluguel, taxa, condomínio e IPTU, mês a mês) e o do inquilino (aluguel pago, com o CPF do locador). Dá para imprimir o de todos os proprietários de uma vez.
- **Planilha**: modelo em Excel para preencher antes do sistema, importação que confere linha por linha e exportação no mesmo formato (dá para ir e voltar sem duplicar).
- **Ajustes**: nome e logo do escritório (sem logo, fica o nome), padrões de multa, juros e taxa, tema claro/escuro, cópia de segurança completa (cadastro e arquivos num arquivo só).

## Telas

| | |
|---|---|
| ![Aluguéis do mês](docs/screenshots/alugueis-desktop-tela.png) | ![Contrato com parcelas](docs/screenshots/contrato-desktop-tela.png) |
| **Aluguéis**: quem pagou, quem deve, o que vence | **Contrato**: prazo, reajuste, garantia e cada aluguel |
| ![Imóvel com carrossel de fotos](docs/screenshots/imovel-desktop-tela.png) | ![Pasta do inquilino](docs/screenshots/pessoa-desktop-tela.png) |
| **Imóvel**: carrossel de fotos e documentos | **Pasta do inquilino**: documentos digitalizados |
| ![Quadro de chaves](docs/screenshots/imoveis-quadro-desktop-tela.png) | ![Planilha](docs/screenshots/planilha-desktop-tela.png) |
| **Quadro de chaves**: uma etiqueta por imóvel | **Planilha**: modelo, importação e exportação |
| ![Repasses](docs/screenshots/repasses-desktop-tela.png) | ![Recibo](docs/screenshots/recibo-desktop-tela.png) |
| **Repasses** aos proprietários | **Recibo** para imprimir ou salvar em PDF |
| ![Informe de rendimentos](docs/screenshots/informe-desktop-tela.png) | ![Demonstrativo do proprietário](docs/screenshots/demonstrativo-desktop-tela.png) |
| **Informe de rendimentos** do ano | **Demonstrativo** mensal do proprietário |

No celular (390 px) e no tema escuro:

| | | | |
|---|---|---|---|
| ![Início no celular](docs/screenshots/inicio-celular-tela.png) | ![Registrar pagamento no celular](docs/screenshots/pagamento-celular.png) | ![Primeiro acesso no celular](docs/screenshots/boas-vindas-celular-tela.png) | ![Contrato no tema escuro](docs/screenshots/contrato-celular-escuro-tela.png) |
| Início | Registrar pagamento | Primeiro acesso | Tema escuro |

As capturas são geradas por `npm run screenshots` (com dados de exemplo inventados) e atualizadas a cada mudança de tela.

## Como rodar

```bash
npm install
npm run dev          # http://localhost:5174
npm run verificar    # typecheck + testes + build + teste no navegador
```

Outros comandos: `npm run screenshots` (capturas em docs/screenshots), `npm run modelo` (gera a planilha modelo a partir de `src/planilha/modelo.json`, precisa de Python com openpyxl), `npm run guia` (gera o guia de preenchimento em PDF e imagem).

## Onde ficam os dados

Há duas versões do mesmo sistema. A **online** tem login e guarda tudo num servidor, para usar em mais de um aparelho: ver [docs/ONLINE.md](docs/ONLINE.md). A **demonstração**, abaixo, não tem servidor.

Neste navegador, neste computador: o cadastro no `localStorage` e os arquivos (contratos digitalizados e fotos) no IndexedDB. Por isso a **cópia de segurança** em Ajustes é importante: ela leva tudo e restaura em outro computador.

O sistema começa **zerado**. Na primeira abertura pede o nome do escritório e oferece três caminhos: começar do zero, subir a planilha ou ver com dados de exemplo (apagáveis com um clique).

## A planilha

Ver [docs/PLANILHA.md](docs/PLANILHA.md). O modelo está em `public/modelo-planilha-esquadro.xlsx` e o guia em [docs/como-preencher-a-planilha.pdf](docs/como-preencher-a-planilha.pdf).

## Documentação

- [CLAUDE.md](CLAUDE.md): regras do projeto para quem for mexer no código.
- [docs/DOMINIO.md](docs/DOMINIO.md): as regras de locação usadas (lei, multa, juros, reajuste, garantia, repasse) e de onde vieram.
- [docs/DESIGN.md](docs/DESIGN.md): o visual "Quadro de chaves" e por que ele é assim.
