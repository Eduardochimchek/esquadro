// Reduz fotos antes de guardar: celular tira foto de 4 a 8 MB; para ver o imóvel ou ler um
// documento, 2000 px em JPEG bastam e ocupam ~10x menos espaço no navegador.

export async function reduzirImagem(arquivo: File | Blob, ladoMaximo = 2000, qualidade = 0.84): Promise<Blob> {
  if (!arquivo.type.startsWith('image/') || arquivo.type === 'image/gif' || arquivo.type === 'image/svg+xml') return arquivo;
  try {
    const bitmap = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
    const escala = Math.min(1, ladoMaximo / Math.max(bitmap.width, bitmap.height));
    if (escala === 1 && arquivo.size < 900 * 1024) {
      bitmap.close();
      return arquivo;
    }
    const largura = Math.round(bitmap.width * escala);
    const altura = Math.round(bitmap.height * escala);
    const canvas = document.createElement('canvas');
    canvas.width = largura;
    canvas.height = altura;
    const ctx = canvas.getContext('2d');
    if (!ctx) return arquivo;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, largura, altura);
    ctx.drawImage(bitmap, 0, 0, largura, altura);
    bitmap.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', qualidade));
    return blob && blob.size < arquivo.size ? blob : arquivo;
  } catch {
    return arquivo;
  }
}

/** Logo do escritório: reduz e devolve data URL (fica no cadastro, aparece no recibo). */
export async function logoParaDataUrl(arquivo: File): Promise<string> {
  const reduzida = arquivo.type === 'image/svg+xml' ? arquivo : await reduzirImagem(arquivo, 480, 0.9);
  if (reduzida.size > 400 * 1024) throw new Error('A logo ficou grande demais. Use uma imagem menor (até 400 KB).');
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result));
    leitor.onerror = () => reject(new Error('Não consegui ler a imagem.'));
    leitor.readAsDataURL(reduzida);
  });
}
