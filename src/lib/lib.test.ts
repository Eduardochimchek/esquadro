import { describe, expect, it } from 'vitest';
import { valorPorExtenso } from './extenso';
import { criarZip, lerZip } from './zip';
import { criarXlsx, lerXlsx, serialParaISO, isoParaSerial } from './xlsx';
import { parsePct } from './numeros';

// node:fs sem depender de @types/node (o projeto só tipa o navegador)
const { readFileSync }: { readFileSync: (caminho: string | URL) => Uint8Array } = await import('node:' + 'fs');

describe('valor por extenso', () => {
  it.each([
    [100, 'um real'],
    [150000, 'mil e quinhentos reais'],
    [123456, 'mil, duzentos e trinta e quatro reais e cinquenta e seis centavos'],
    [185000, 'mil, oitocentos e cinquenta reais'],
    [10000000, 'cem mil reais'],
    [210001, 'dois mil e cem reais e um centavo'],
    [100000000, 'um milhão de reais'],
    [99, 'noventa e nove centavos'],
  ])('%i', (c, texto) => expect(valorPorExtenso(c)).toBe(texto));
});

describe('zip', () => {
  it('ida e volta sem compressão', async () => {
    const zip = criarZip([
      { nome: 'a.txt', dados: 'olá, mundo' },
      { nome: 'pasta/b.xml', dados: '<x>ç</x>' },
    ]);
    const lido = await lerZip(zip);
    expect(new TextDecoder().decode(lido.get('a.txt'))).toBe('olá, mundo');
    expect(new TextDecoder().decode(lido.get('pasta/b.xml'))).toBe('<x>ç</x>');
  });
  it('recusa arquivo que não é zip', async () => {
    await expect(lerZip(new TextEncoder().encode('não sou zip'))).rejects.toThrow(/xlsx/);
  });
});

describe('xlsx', () => {
  it('datas de série do Excel', () => {
    expect(serialParaISO(46027)).toBe('2026-01-05');
    expect(isoParaSerial('2026-01-05')).toBe(46027);
    expect(serialParaISO(1)).toBe('1900-01-01');
  });

  it('grava e lê de volta (data, dinheiro, %, texto com zero à esquerda)', async () => {
    const arquivo = criarXlsx([
      {
        nome: 'Teste',
        colunas: [
          { titulo: 'Código', formato: 'texto' },
          { titulo: 'Início', formato: 'data' },
          { titulo: 'Aluguel', formato: 'dinheiro' },
          { titulo: 'Multa', formato: 'pct' },
          { titulo: 'CPF', formato: 'texto' },
        ],
        linhas: [['CON-001', '2026-03-10', 1850.5, 10, '012.345.678-90']],
      },
    ]);
    const [aba] = await lerXlsx(arquivo);
    expect(aba.nome).toBe('Teste');
    expect(aba.linhas[0]).toEqual(['Código', 'Início', 'Aluguel', 'Multa', 'CPF']);
    expect(aba.linhas[1]).toEqual(['CON-001', '2026-03-10', 1850.5, 10, '012.345.678-90']);
  });

  it('lê o modelo gerado pelo openpyxl (strings compartilhadas, estilos, abas ocultas)', async () => {
    const buf = readFileSync(new URL('../../public/modelo-planilha-esquadro.xlsx', import.meta.url));
    const abas = await lerXlsx(new Uint8Array(buf));
    expect(abas.map((a) => a.nome)).toEqual(['Leia-me', 'Proprietários', 'Imóveis', 'Inquilinos', 'Fiadores', 'Contratos', 'Pagamentos', 'Listas']);
    expect(abas.at(-1)!.oculta).toBe(true);
    const contratos = abas.find((a) => a.nome === 'Contratos')!;
    expect(contratos.linhas[0][0]).toBe('Código');
    expect(contratos.linhas[2][0]).toBe('EXEMPLO');
    // exemplo: início como data e multa como percentual
    const titulos = contratos.linhas[0];
    expect(contratos.linhas[2][titulos.indexOf('Início')]).toBe('2026-03-10');
    expect(contratos.linhas[2][titulos.indexOf('Multa por atraso (%)')]).toBe(10);
    expect(contratos.linhas[3][0]).toBe('CON-001');
  });
});

describe('percentual digitado', () => {
  it.each([
    ['10', 1000],
    ['0,5', 50],
    ['4,52%', 452],
    ['', undefined],
  ])('%s', (e, r) => expect(parsePct(e)).toBe(r));
});
