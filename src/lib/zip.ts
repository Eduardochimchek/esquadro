// Zip mínimo, sem dependência: o .xlsx é um zip de arquivos XML.
// Leitura: entende "store" (0) e "deflate" (8), descompactando com o DecompressionStream
// nativo do navegador (e do Node). Escrita: só "store", que todo leitor de zip aceita.

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(dados: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < dados.length; i++) c = TABELA_CRC[(c ^ dados[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function inflar(dados: Uint8Array): Promise<Uint8Array> {
  const fluxo = new Blob([dados as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(fluxo).arrayBuffer());
}

/** Lê todos os arquivos de um zip. Lança erro se não for zip. */
export async function lerZip(buffer: ArrayBuffer | Uint8Array): Promise<Map<string, Uint8Array>> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // fim do diretório central: assinatura 0x06054b50, procurada de trás para frente
  let fim = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      fim = i;
      break;
    }
  }
  if (fim < 0) throw new Error('O arquivo não é uma planilha do Excel (.xlsx) válida.');
  const total = dv.getUint16(fim + 10, true);
  let p = dv.getUint32(fim + 16, true);
  const decodificador = new TextDecoder();
  const arquivos = new Map<string, Uint8Array>();
  for (let n = 0; n < total; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('Planilha corrompida (diretório do zip).');
    const metodo = dv.getUint16(p + 10, true);
    const tamCompactado = dv.getUint32(p + 20, true);
    const tamNome = dv.getUint16(p + 28, true);
    const tamExtra = dv.getUint16(p + 30, true);
    const tamComentario = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const nome = decodificador.decode(bytes.subarray(p + 46, p + 46 + tamNome));
    p += 46 + tamNome + tamExtra + tamComentario;
    if (nome.endsWith('/')) continue;
    const nomeLocal = dv.getUint16(local + 26, true);
    const extraLocal = dv.getUint16(local + 28, true);
    const inicio = local + 30 + nomeLocal + extraLocal;
    const bruto = bytes.subarray(inicio, inicio + tamCompactado);
    if (metodo === 0) arquivos.set(nome, bruto);
    else if (metodo === 8) arquivos.set(nome, await inflar(bruto));
    else throw new Error(`Compactação não suportada na planilha (método ${metodo}).`);
  }
  return arquivos;
}

/** Monta um zip sem compressão. */
export function criarZip(entradas: { nome: string; dados: Uint8Array | string }[]): Uint8Array {
  const cod = new TextEncoder();
  const partes: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let deslocamento = 0;
  // data fixa (1/1/2026 00:00) em formato DOS: o conteúdo não depende da hora em que foi gerado
  const hora = 0;
  const data = ((2026 - 1980) << 9) | (1 << 5) | 1;
  for (const e of entradas) {
    const nome = cod.encode(e.nome);
    const dados = typeof e.dados === 'string' ? cod.encode(e.dados) : e.dados;
    const crc = crc32(dados);
    const cab = new Uint8Array(30 + nome.length);
    const dv = new DataView(cab.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0x0800, true); // nomes em UTF-8
    dv.setUint16(8, 0, true);
    dv.setUint16(10, hora, true);
    dv.setUint16(12, data, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, dados.length, true);
    dv.setUint32(22, dados.length, true);
    dv.setUint16(26, nome.length, true);
    cab.set(nome, 30);
    partes.push(cab, dados);

    const c = new Uint8Array(46 + nome.length);
    const dc = new DataView(c.buffer);
    dc.setUint32(0, 0x02014b50, true);
    dc.setUint16(4, 20, true);
    dc.setUint16(6, 20, true);
    dc.setUint16(8, 0x0800, true);
    dc.setUint16(10, 0, true);
    dc.setUint16(12, hora, true);
    dc.setUint16(14, data, true);
    dc.setUint32(16, crc, true);
    dc.setUint32(20, dados.length, true);
    dc.setUint32(24, dados.length, true);
    dc.setUint16(28, nome.length, true);
    dc.setUint32(42, deslocamento, true);
    c.set(nome, 46);
    central.push(c);
    deslocamento += cab.length + dados.length;
  }
  const tamCentral = central.reduce((s, c) => s + c.length, 0);
  const fim = new Uint8Array(22);
  const df = new DataView(fim.buffer);
  df.setUint32(0, 0x06054b50, true);
  df.setUint16(8, entradas.length, true);
  df.setUint16(10, entradas.length, true);
  df.setUint32(12, tamCentral, true);
  df.setUint32(16, deslocamento, true);
  const tudo = [...partes, ...central, fim];
  const saida = new Uint8Array(tudo.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of tudo) {
    saida.set(p, o);
    o += p.length;
  }
  return saida;
}
