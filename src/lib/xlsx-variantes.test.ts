// Planilhas escritas por outros programas: o leitor tem de entender o que o Excel, o Google
// Planilhas, o LibreOffice e sistemas .NET gravam, não só o que o próprio Esquadro grava.
import { describe, expect, it } from 'vitest';
import { criarZip } from './zip';
import { lerXlsx } from './xlsx';

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const NS_R = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

function montar(opcoes: { workbook?: string; planilha: string; compartilhados?: string; estilos?: string }) {
  const rels = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`;
  const entradas = [
    { nome: 'xl/workbook.xml', dados: opcoes.workbook ?? `<?xml version="1.0"?><workbook ${NS} ${NS_R}><sheets><sheet name="Contratos" sheetId="1" r:id="rId1"/></sheets></workbook>` },
    { nome: 'xl/_rels/workbook.xml.rels', dados: rels },
    { nome: 'xl/worksheets/sheet1.xml', dados: opcoes.planilha },
  ];
  if (opcoes.compartilhados) entradas.push({ nome: 'xl/sharedStrings.xml', dados: opcoes.compartilhados });
  if (opcoes.estilos) entradas.push({ nome: 'xl/styles.xml', dados: opcoes.estilos });
  return criarZip(entradas);
}

describe('planilha gravada por outros programas', () => {
  it('prefixo de namespace (<x:c>), comum em arquivo gerado por sistema .NET', async () => {
    const X = 'xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
    const arquivo = montar({
      workbook: `<?xml version="1.0"?><x:workbook ${X} xmlns:rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><x:sheets><x:sheet name="Imóveis" sheetId="1" rel:id="rId1"/></x:sheets></x:workbook>`,
      planilha: `<x:worksheet ${X}><x:sheetData><x:row r="1"><x:c r="A1" t="inlineStr"><x:is><x:t>Código</x:t></x:is></x:c><x:c r="B1" t="inlineStr"><x:is><x:t>Aluguel</x:t></x:is></x:c></x:row><x:row r="2"><x:c r="A2" t="inlineStr"><x:is><x:t>IMO-001</x:t></x:is></x:c><x:c r="B2"><x:v>1850.5</x:v></x:c></x:row></x:sheetData></x:worksheet>`,
    });
    const [aba] = await lerXlsx(arquivo);
    expect(aba.nome).toBe('Imóveis');
    expect(aba.linhas).toEqual([
      ['Código', 'Aluguel'],
      ['IMO-001', 1850.5],
    ]);
  });

  it('linha e célula sem posição (r é opcional no formato)', async () => {
    const arquivo = montar({
      planilha: `<worksheet ${NS}><sheetData><row><c t="inlineStr"><is><t>a</t></is></c><c><v>1</v></c></row><row r="4"><c t="inlineStr"><is><t>b</t></is></c><c r="D4"><v>2</v></c><c><v>3</v></c></row><row><c><v>4</v></c></row></sheetData></worksheet>`,
    });
    const [aba] = await lerXlsx(arquivo);
    expect(aba.linhas[0]).toEqual(['a', 1]);
    expect(aba.linhas[3]).toEqual(['b', null, null, 2, 3]);
    expect(aba.linhas[4]).toEqual([4]);
  });

  it('Google Planilhas: texto embutido (inlineStr), fórmula com texto e data no formato do Google', async () => {
    const arquivo = montar({
      estilos: `<styleSheet ${NS}><numFmts count="1"><numFmt numFmtId="165" formatCode="d/m/yyyy"/></numFmts><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="165" applyNumberFormat="1"/></cellXfs></styleSheet>`,
      planilha: `<worksheet ${NS}><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Maria &amp; José</t></is></c><c r="B1" s="1"><v>46239</v></c><c r="C1" t="str"><f>A1</f><v>Maria &amp; José</v></c><c r="D1" t="e"><v>#N/A</v></c></row></sheetData></worksheet>`,
    });
    const [aba] = await lerXlsx(arquivo);
    expect(aba.linhas[0]).toEqual(['Maria & José', '2026-08-05', 'Maria & José']);
  });

  it('Excel antigo de Mac (datas a partir de 1904) e texto com formatação no meio', async () => {
    const arquivo = montar({
      workbook: `<?xml version="1.0"?><workbook ${NS} ${NS_R}><workbookPr date1904="1"/><sheets><sheet name="Contratos" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      estilos: `<styleSheet ${NS}><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14" applyNumberFormat="1"/></cellXfs></styleSheet>`,
      compartilhados: `<sst ${NS}><si><r><t>Rua das </t></r><r><rPr><b/></rPr><t>Acácias</t></r><rPh><t>ふりがな</t></rPh></si></sst>`,
      planilha: `<worksheet ${NS}><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" s="1"><v>44777</v></c></row></sheetData></worksheet>`,
    });
    const [aba] = await lerXlsx(arquivo);
    // 44777 no sistema 1904 = 44777 + 1462 no sistema 1900 = 05/08/2026
    expect(aba.linhas[0]).toEqual(['Rua das Acácias', '2026-08-05']);
  });

  it('arquivo que não é planilha dá mensagem clara', async () => {
    await expect(lerXlsx(new TextEncoder().encode('isto não é um zip'))).rejects.toThrow(/não é uma planilha/);
    await expect(lerXlsx(criarZip([{ nome: 'word/document.xml', dados: '<w/>' }]))).rejects.toThrow(/Não encontrei as abas/);
  });
});
