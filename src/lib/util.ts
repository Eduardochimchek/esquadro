// Pequenos utilitários sem dependências: ids, download, cópia e limites de arquivo.

export function uid(prefixo = ''): string {
  const aleatorio = globalThis.crypto?.randomUUID?.().replace(/-/g, '').slice(0, 10) ?? Math.random().toString(36).slice(2, 12);
  return prefixo + Date.now().toString(36) + aleatorio;
}

export function baixarArquivo(nome: string, conteudo: string | Blob | Uint8Array, tipo = 'application/octet-stream'): void {
  const blob =
    conteudo instanceof Blob
      ? conteudo
      : new Blob([typeof conteudo === 'string' ? conteudo : (conteudo as Uint8Array<ArrayBuffer>)], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
}

/** Nome de arquivo seguro para baixar: sem barra, dois-pontos e afins. */
export const nomeDeArquivo = (s: string): string =>
  s
    .normalize('NFC')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);

export function tamanhoLegivel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
}

/** Limites de upload: documento digitalizado e foto (fotos são reduzidas antes de guardar). */
export const LIMITE_DOCUMENTO_BYTES = 20 * 1024 * 1024;
export const LIMITE_PLANILHA_BYTES = 15 * 1024 * 1024;
export const LIMITE_BACKUP_BYTES = 1024 * 1024 * 1024;
export const TIPOS_DOCUMENTO = 'application/pdf,image/*';
