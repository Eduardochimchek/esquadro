# Design: "Quadro de chaves"

## Ideia

Todo escritório de aluguel tem um quadro na parede com as chaves penduradas, cada uma com uma etiqueta de papel-manilha escrita à mão. Quando a chave está no quadro, o imóvel está vago; quando a etiqueta tem carimbo vermelho, tem problema. O sistema usa essa imagem uma vez, com força (o quadro de chaves no Início e na tela de imóveis), e o resto é papel, tinta e tabela, sem enfeite.

Ponto de partida: a skill [frontend-design](https://claude.com/blog/improving-frontend-design-through-skills) da Anthropic (escolher uma direção clara e um elemento memorável, fugir do visual genérico) e o catálogo de padrões de "cara de IA" do [Impeccable](https://github.com/pbakaus/impeccable), usado como auditor (`npx impeccable detect`, sem instalar no projeto). Comparativo das skills: [Bitdoze](https://www.bitdoze.com/best-ai-skills-for-web-design/).

Estilo: **meio-termo**. Moderno na estrutura (espaço, tipografia grande, uma coluna no celular), antigo nos materiais (parede caiada, veneziana verde, etiqueta manilha, latão das chaves, carimbo).

## Cores (src/styles/tokens.css)

| Token | Claro | Uso |
|---|---|---|
| `--cal` | #EEF0EC | Fundo (parede caiada) |
| `--tinta` | #1F2A2E | Texto (grafite) |
| `--veneziana` | #2F5D50 | Marca, botão principal, quadro |
| `--manilha` | #E8D8A8 | Só etiquetas de chave e destaques de planilha |
| `--latao` | #8A6A2A | Prego, chave, números de passo |
| `--critico` | #B42318 | Atraso, erro, ação destrutiva |
| `--atencao` | #9A5A06 | Vence logo, reajuste, contrato terminando |

Tema escuro redefine os mesmos tokens. Cor é informação: status sempre com rótulo (carimbo), nunca só cor. As cores podem mudar com o Reginaldo; troque nos tokens.

## Tipografia

Uma família só: **Archivo** (variável em peso e largura, auto-hospedada). Títulos e números grandes em largura condensada (~72 a 80%), interface em largura normal. Colunas de números com `tabular-nums`.

## Proibido

Inter, gradiente roxo/azul, glassmorphism, grade de cartões ícone+título+texto, emojis, pílulas pastel de status, biblioteca de ícones genérica, Tailwind/shadcn, texto todo em maiúsculas como rótulo.

## Celular

Tudo em uma coluna em 390 px, barra de navegação embaixo (Início, Aluguéis, Contratos, Imóveis, Mais), diálogos como folha que sobe de baixo, tabela de aluguéis vira cartões. Foto do documento pela câmera do celular direto na pasta. O `npm run screenshots` acusa rolagem lateral.
