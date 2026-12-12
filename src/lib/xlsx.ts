// Planilha do Excel (.xlsx) sem biblioteca: leitura e escrita do básico que o sistema usa.
//
// Leitura: devolve o que a pessoa VÊ na célula, já interpretado:
//  - data formatada como data  -> 'YYYY-MM-DD'
//  - número formatado como %    -> número em pontos percentuais (10% -> 10)
//  - texto, número, booleano    -> como estão (fórmulas: o último valor calculado)
// Escrita: abas simples com cabeçalho, larguras e formatos (data, dinheiro, %), sem fórmulas.

import { criarZip, lerZip } from './zip';

export type Celula = string | number | boolean | null;

export interface AbaLida {
  nome: string;
  oculta: boolean;
  linhas: Celula[][];
}

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decodificarXml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTIDADES[e.toLowerCase()] ?? m;
  });
}

const escaparXml = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // caracteres de controle não são aceitos em XML 1.0
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

function atributos(tag: string): Record<string, string> {
  const r: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)) r[m[1]] = decodificarXml(m[2]);
  for (const m of tag.matchAll(/([\w:]+)\s*=\s*'([^']*)'/g)) r[m[1]] = decodificarXml(m[2]);
  return r;
}

/** Texto de um <si> ou <is>: junta os <t>, ignorando a fonética (<rPh>). */
function textoRico(xml: string): string {
  const semFonetica = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  let s = '';
  for (const m of semFonetica.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>|<t\b[^>]*\/>/g)) s += decodificarXml(m[1] ?? '');
  return s;
}

/** "A" -> 0, "Z" -> 25, "AA" -> 26 */
export function colunaParaIndice(letras: string): number {
  let n = 0;
  for (const c of letras.toUpperCase()) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

export function indiceParaColuna(i: number): string {
  let s = '';
  let n = i + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

const FORMATOS_DATA_EMBUTIDOS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);

type Formato = 'data' | 'pct' | null;

function tipoDoFormato(id: number, codigo?: string): Formato {
  if (id === 9 || id === 10) return 'pct';
  if (FORMATOS_DATA_EMBUTIDOS.has(id)) return 'data';
  if (!codigo) return null;
  // tira texto entre aspas, colchetes ([$-416], [Red]) e caracteres escapados
  const limpo = codigo.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '').replace(/_./g, '');
  if (/%/.test(limpo)) return 'pct';
  if (/general/i.test(limpo)) return null;
  if (/[dmyhs]/i.test(limpo.replace(/E\+|E-/g, ''))) return 'data';
  return null;
}

/** Número de série do Excel -> 'YYYY-MM-DD' (sistema 1900, com o falso 29/02/1900, ou 1904). */
export function serialParaISO(serial: number, sistema1904 = false): string {
  const dias = Math.floor(serial + 1e-9);
  const base = sistema1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const ajuste = !sistema1904 && dias < 61 ? 1 : 0;
  return new Date(base + (dias + ajuste) * 86_400_000).toISOString().slice(0, 10);
}

export function isoParaSerial(iso: string): number {
  const [a, m, d] = iso.split('-').map(Number);
  return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000);
}

/**
 * XML de dentro do .xlsx sem prefixo de namespace: planilhas geradas por outros sistemas
 * (.NET, alguns ERPs) escrevem <x:row><x:c>; Excel, Google e LibreOffice escrevem <row><c>.
 */
const decodificar = (b?: Uint8Array) => (b ? new TextDecoder().decode(b).replace(/<(\/?)[A-Za-z_][\w.-]*:(?=[A-Za-z_])/g, '<$1') : '');

function caminhoNoZip(alvo: string): string {
  if (alvo.startsWith('/')) return alvo.slice(1);
  // relativo a xl/
  const partes = `xl/${alvo}`.split('/');
  const saida: string[] = [];
  for (const p of partes) {
    if (p === '..') saida.pop();
    else if (p && p !== '.') saida.push(p);
  }
  return saida.join('/');
}

export async function lerXlsx(buffer: ArrayBuffer | Uint8Array): Promise<AbaLida[]> {
  const zip = await lerZip(buffer);
  const workbook = decodificar(zip.get('xl/workbook.xml'));
  if (!workbook) throw new Error('Não encontrei as abas dentro da planilha. Salve como "Pasta de Trabalho do Excel (.xlsx)".');
  const sistema1904 = /date1904\s*=\s*"(1|true)"/i.test(workbook);

  const rels = new Map<string, string>();
  for (const m of decodificar(zip.get('xl/_rels/workbook.xml.rels')).matchAll(/<Relationship\b[^>]*>/g)) {
    const a = atributos(m[0]);
    if (a.Id && a.Target) rels.set(a.Id, caminhoNoZip(a.Target));
  }

  const compartilhados: string[] = [];
  for (const m of decodificar(zip.get('xl/sharedStrings.xml')).matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>|<si\s*\/>/g)) {
    compartilhados.push(textoRico(m[1] ?? ''));
  }

  const estilos = decodificar(zip.get('xl/styles.xml'));
  const codigos = new Map<number, string>();
  for (const m of estilos.matchAll(/<numFmt\b[^>]*>/g)) {
    const a = atributos(m[0]);
    codigos.set(Number(a.numFmtId), a.formatCode ?? '');
  }
  const formatos: Formato[] = [];
  const blocoXfs = estilos.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/)?.[1] ?? '';
  for (const m of blocoXfs.matchAll(/<xf\b[^>]*>/g)) {
    const id = Number(atributos(m[0]).numFmtId ?? 0);
    formatos.push(tipoDoFormato(id, codigos.get(id)));
  }

  const abas: AbaLida[] = [];
  for (const m of workbook.matchAll(/<sheet\b[^>]*>/g)) {
    const a = atributos(m[0]);
    // o id da relação costuma vir como r:id, mas o prefixo é livre
    const relId = a['r:id'] ?? Object.entries(a).find(([k]) => /:id$/.test(k))?.[1] ?? '';
    const xml = decodificar(zip.get(rels.get(relId) ?? ''));
    const linhas: Celula[][] = [];
    // a posição (r="B7") é opcional no formato: sem ela, conta linha a linha e célula a célula
    let linAnterior = -1;
    for (const row of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const rLinha = Number(atributos(row[1]).r);
      const linDaRow = Number.isInteger(rLinha) && rLinha > 0 ? rLinha - 1 : linAnterior + 1;
      linAnterior = linDaRow;
      let colAnterior = -1;
      for (const c of (row[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const at = atributos(c[1]);
        const ref = at.r?.match(/^([A-Z]+)(\d+)$/i);
        const col = ref ? colunaParaIndice(ref[1]) : colAnterior + 1;
        const lin = ref ? Number(ref[2]) - 1 : linDaRow;
        colAnterior = col;
        const corpo = c[2] ?? '';
        const v = corpo.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)?.[1];
        let valor: Celula = null;
        switch (at.t) {
          case 's':
            valor = v != null ? (compartilhados[Number(v)] ?? '') : null;
            break;
          case 'inlineStr':
            valor = textoRico(corpo.match(/<is\b[^>]*>([\s\S]*?)<\/is>/)?.[1] ?? '');
            break;
          case 'str':
            valor = v != null ? decodificarXml(v) : null;
            break;
          case 'b':
            valor = v === '1';
            break;
          case 'e':
            valor = null; // #N/D, #REF!: célula com erro conta como vazia
            break;
          default: {
            if (v == null || v === '') break;
            const n = Number(v);
            if (!Number.isFinite(n)) {
              valor = decodificarXml(v);
              break;
            }
            const f = formatos[Number(at.s ?? 0)] ?? null;
            if (f === 'data') valor = serialParaISO(n, sistema1904);
            else if (f === 'pct') valor = Math.round(n * 100 * 1e6) / 1e6;
            else valor = n;
          }
        }
        if (typeof valor === 'string' && valor.trim() === '') valor = null;
        if (valor == null) continue;
        while (linhas.length <= lin) linhas.push([]);
        const linha = linhas[lin];
        while (linha.length < col) linha.push(null);
        linha[col] = valor;
      }
    }
    abas.push({ nome: a.name ?? `Aba ${abas.length + 1}`, oculta: a.state === 'hidden' || a.state === 'veryHidden', linhas });
  }
  return abas;
}

// ---------------- escrita ----------------

export type FormatoColuna = 'texto' | 'data' | 'dinheiro' | 'pct' | 'numero';

export interface AbaParaGravar {
  nome: string;
  colunas: { titulo: string; largura?: number; formato?: FormatoColuna }[];
  /** data: 'YYYY-MM-DD'; dinheiro: reais (número); pct: pontos percentuais (10 = 10%) */
  linhas: (string | number | null | undefined)[][];
}

const ESTILO = { padrao: 0, cabecalho: 1, data: 2, dinheiro: 3, pct: 4, texto: 5 } as const;

const ESTILOS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8D8A8"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function celulaXml(ref: string, valor: string | number | null | undefined, formato: FormatoColuna | undefined, estiloTexto: number): string {
  if (valor == null || valor === '') return '';
  if (formato === 'data' && typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    return `<c r="${ref}" s="${ESTILO.data}"><v>${isoParaSerial(valor)}</v></c>`;
  }
  if (typeof valor === 'number' && Number.isFinite(valor)) {
    if (formato === 'dinheiro') return `<c r="${ref}" s="${ESTILO.dinheiro}"><v>${valor}</v></c>`;
    if (formato === 'pct') return `<c r="${ref}" s="${ESTILO.pct}"><v>${Math.round((valor / 100) * 1e8) / 1e8}</v></c>`;
    if (formato !== 'texto') return `<c r="${ref}"><v>${valor}</v></c>`;
  }
  return `<c r="${ref}" t="inlineStr" s="${estiloTexto}"><is><t xml:space="preserve">${escaparXml(String(valor))}</t></is></c>`;
}

function abaXml(aba: AbaParaGravar): string {
  const cols = aba.colunas
    .map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.largura ?? Math.max(12, Math.min(40, c.titulo.length + 4))}" customWidth="1"/>`)
    .join('');
  const cab = aba.colunas.map((c, i) => celulaXml(`${indiceParaColuna(i)}1`, c.titulo, 'texto', ESTILO.cabecalho)).join('');
  const linhas = aba.linhas
    .map((l, li) => {
      const r = li + 2;
      const celulas = aba.colunas
        .map((c, ci) => celulaXml(`${indiceParaColuna(ci)}${r}`, l[ci], c.formato, c.formato === 'texto' ? ESTILO.texto : ESTILO.padrao))
        .join('');
      return `<row r="${r}">${celulas}</row>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${cols}</cols>
<sheetData><row r="1">${cab}</row>${linhas}</sheetData>
</worksheet>`;
}

const nomeDeAba = (s: string) => s.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31) || 'Aba';

export function criarXlsx(abas: AbaParaGravar[]): Uint8Array {
  const nomes = abas.map((a) => escaparXml(nomeDeAba(a.nome)));
  const tipos = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${abas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n')}
</Types>`;
  const relsRaiz = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>${nomes.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>
</workbook>`;
  const relsWb = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${abas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('\n')}
<Relationship Id="rId${abas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;
  return criarZip([
    { nome: '[Content_Types].xml', dados: tipos },
    { nome: '_rels/.rels', dados: relsRaiz },
    { nome: 'xl/workbook.xml', dados: workbook },
    { nome: 'xl/_rels/workbook.xml.rels', dados: relsWb },
    { nome: 'xl/styles.xml', dados: ESTILOS_XML },
    ...abas.map((a, i) => ({ nome: `xl/worksheets/sheet${i + 1}.xml`, dados: abaXml(a) })),
  ]);
}

export const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
