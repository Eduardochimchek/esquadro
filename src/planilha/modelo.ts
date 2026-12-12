// Especificação da planilha (fonte única): o mesmo modelo.json gera o arquivo do Excel
// (scripts/gerar-modelo.py), lê a planilha preenchida (importar.ts) e exporta os dados (exportar.ts).

import bruto from './modelo.json';

export type TipoColuna = 'codigo' | 'texto' | 'lista' | 'documento' | 'telefone' | 'cep' | 'data' | 'mes' | 'dinheiro' | 'pct' | 'inteiro' | 'numero' | 'ref' | 'auto';

export interface ColunaModelo {
  chave: string;
  titulo: string;
  tipo: TipoColuna;
  obrigatorio?: boolean;
  largura?: number;
  dica?: string;
  lista?: string;
  ref?: ChaveAba;
  formula?: string;
}

export type ChaveAba = 'proprietarios' | 'imoveis' | 'inquilinos' | 'fiadores' | 'contratos' | 'pagamentos';

export interface AbaModelo {
  chave: ChaveAba;
  nome: string;
  prefixo: string;
  descricao: string;
  colunas: ColunaModelo[];
}

export const MODELO = bruto as unknown as { versao: number; listas: Record<string, string[]>; abas: AbaModelo[] };

export const abaDoModelo = (chave: ChaveAba): AbaModelo => MODELO.abas.find((a) => a.chave === chave)!;

/** Normaliza para comparar títulos e valores de lista: sem acento, sem pontuação, minúsculo. */
export const normalizarTitulo = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export const ARQUIVO_MODELO = 'modelo-planilha-esquadro.xlsx';
