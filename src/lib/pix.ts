// PIX "copia e cola" no formato BR Code (EMV) do Banco Central, com CRC16 conferível.
// Na demonstração a chave é fictícia: um app de banco lê o código, mas não acha o recebedor.

import { cnpjValido, cpfValido, normalizarCnpj, soDigitos } from './br';

const campo = (id: string, valor: string) => `${id}${String(valor.length).padStart(2, '0')}${valor}`;

/** CRC16-CCITT (polinômio 0x1021, valor inicial 0xFFFF), como pede o manual do BR Code. */
export function crc16(texto: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(texto)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

const semAcento = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, '')
    .toUpperCase();

export function pixCopiaECola(p: { chave: string; nome: string; cidade: string; valor: number; txid: string }): string {
  const conta = campo('00', 'br.gov.bcb.pix') + campo('01', p.chave);
  const corpo =
    campo('00', '01') +
    campo('26', conta) +
    campo('52', '0000') +
    campo('53', '986') +
    campo('54', (p.valor / 100).toFixed(2)) +
    campo('58', 'BR') +
    campo('59', semAcento(p.nome).slice(0, 25)) +
    campo('60', semAcento(p.cidade).slice(0, 15)) +
    campo('62', campo('05', p.txid.replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***')) +
    '6304';
  return corpo + crc16(corpo);
}

export type TipoChavePix = 'CPF' | 'CNPJ' | 'e-mail' | 'celular' | 'chave aleatória';

/**
 * Lê a chave como a pessoa digitou e devolve no formato que o BR Code pede: CPF e CNPJ só com
 * os números (CNPJ pode ter letras), celular com +55 e DDD, e-mail e chave aleatória em minúsculas.
 * Número com parênteses ou + é celular; 11 dígitos sem isso e com CPF válido é CPF.
 */
export function chavePix(entrada?: string | null): { tipo: TipoChavePix; chave: string } | undefined {
  const t = (entrada ?? '').trim();
  if (!t) return undefined;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return { tipo: 'e-mail', chave: t.toLowerCase() };
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t)) return { tipo: 'chave aleatória', chave: t.toLowerCase() };
  const cnpj = normalizarCnpj(t);
  if (/[A-Z]/.test(cnpj) && cnpjValido(cnpj)) return { tipo: 'CNPJ', chave: cnpj };
  if (/[^0-9\s().+\-/]/.test(t)) return undefined;
  const d = soDigitos(t);
  // escrito como CPF (com pontos) ou CNPJ (com barra): só vale se o dígito conferir
  if (/^\d{3}\.\d{3}\.\d{3}-?\d{2}$/.test(t)) return cpfValido(d) ? { tipo: 'CPF', chave: d } : undefined;
  if (t.includes('/')) return d.length === 14 && cnpjValido(d) ? { tipo: 'CNPJ', chave: d } : undefined;
  const pareceTelefone = /[()+]/.test(t);
  if (!pareceTelefone && d.length === 11 && cpfValido(d)) return { tipo: 'CPF', chave: d };
  if (!pareceTelefone && d.length === 14 && cnpjValido(d)) return { tipo: 'CNPJ', chave: d };
  if (t.startsWith('+')) return /^55\d{10,11}$/.test(d) ? { tipo: 'celular', chave: `+${d}` } : undefined;
  const nacional = d.replace(/^0+/, '');
  if (/^[1-9]{2}9\d{8}$/.test(nacional)) return { tipo: 'celular', chave: `+55${nacional}` };
  if (/^55[1-9]{2}9\d{8}$/.test(nacional)) return { tipo: 'celular', chave: `+${nacional}` };
  return undefined;
}

/** Copia e cola com valor para receber na chave do escritório (undefined se a chave não for reconhecida). */
export function pixParaReceber(p: { chave?: string; nome: string; cidade?: string; valor: number; txid: string }): string | undefined {
  const ch = chavePix(p.chave);
  if (!ch || p.valor <= 0) return undefined;
  return pixCopiaECola({ chave: ch.chave, nome: p.nome || 'RECEBEDOR', cidade: p.cidade || 'BRASIL', valor: p.valor, txid: p.txid });
}

export function pixValido(codigo: string): boolean {
  return codigo.length > 8 && crc16(codigo.slice(0, -4)) === codigo.slice(-4);
}
