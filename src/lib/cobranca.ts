// Mensagens prontas para o WhatsApp (link wa.me aberto pelo próprio usuário; nada sai por servidor).

import { dataBR, diffDias, mesLongo, type ISODate } from './dates';
import { moeda } from './format';
import { soDigitos } from './br';

export function telefoneWhatsApp(entrada?: string | null): string | null {
  if (!entrada) return null;
  let d = soDigitos(entrada).replace(/^0+/, '');
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) return d;
  return null;
}

export function linkWhatsApp(texto: string, telefone?: string | null): string {
  const tel = telefoneWhatsApp(telefone);
  return `https://wa.me/${tel ?? ''}?text=${encodeURIComponent(texto)}`;
}

export interface DadosLembrete {
  escritorio: string;
  nome: string;
  imovel: string;
  ref: string;
  vencimento: ISODate;
  valor: number;
  hoje: ISODate;
  pix?: string;
  /** PIX copia e cola já com o valor (ver lib/pix.ts) */
  pixCodigo?: string;
  pixValor?: number;
  multa?: number;
  juros?: number;
}

/** Tom muda conforme a data: lembrete antes, aviso no dia, cobrança educada depois. */
export function mensagemAluguel(d: DadosLembrete): string {
  const ola = `Olá, ${d.nome}! Aqui é ${d.escritorio ? `da ${d.escritorio}` : 'da administração do seu aluguel'}.`;
  const mes = mesLongo(d.ref);
  const linhas = [ola, ''];
  const dias = diffDias(d.vencimento, d.hoje);
  if (dias > 0) {
    linhas.push(`Passando para lembrar que o aluguel de ${mes} (${d.imovel}), no valor de ${moeda(d.valor)}, vence ${dias === 1 ? 'amanhã' : `em ${dias} dias`}, dia ${dataBR(d.vencimento)}.`);
  } else if (dias === 0) {
    linhas.push(`Lembrando que o aluguel de ${mes} (${d.imovel}), no valor de ${moeda(d.valor)}, vence hoje.`);
  } else {
    linhas.push(`O aluguel de ${mes} (${d.imovel}), de ${moeda(d.valor)}, venceu em ${dataBR(d.vencimento)} e ainda não aparece como pago por aqui.`);
    if (d.multa || d.juros) linhas.push(`Pagando hoje, com multa e juros do contrato, fica ${moeda(d.valor + (d.multa ?? 0) + (d.juros ?? 0))}.`);
    linhas.push('Se já pagou, pode desconsiderar e me mandar o comprovante. Se precisar combinar uma data, é só responder.');
  }
  if (d.pix) linhas.push('', `Chave PIX: ${d.pix}`);
  if (d.pixCodigo) linhas.push('', `PIX copia e cola${d.pixValor ? `, já com o valor de ${moeda(d.pixValor)}` : ''}:`, d.pixCodigo);
  linhas.push('', 'Obrigado!');
  return linhas.join('\n');
}

export function mensagemReajuste(p: { escritorio: string; nome: string; imovel: string; indice: string; pct: string; valorAntigo: number; valorNovo: number; aPartirDe: string }): string {
  return [
    `Olá, ${p.nome}! Aqui é ${p.escritorio ? `da ${p.escritorio}` : 'da administração do seu aluguel'}.`,
    '',
    `Seu contrato (${p.imovel}) fez aniversário e, como previsto, o aluguel é reajustado pelo ${p.indice} acumulado em 12 meses: ${p.pct}.`,
    `O valor passa de ${moeda(p.valorAntigo)} para ${moeda(p.valorNovo)} a partir do vencimento de ${mesLongo(p.aPartirDe)}.`,
    '',
    'Qualquer dúvida, estou à disposição.',
  ].join('\n');
}

export function mensagemFimContrato(p: { escritorio: string; nome: string; imovel: string; fim: ISODate }): string {
  return [
    `Olá, ${p.nome}! Aqui é ${p.escritorio ? `da ${p.escritorio}` : 'da administração do seu aluguel'}.`,
    '',
    `O contrato de locação de ${p.imovel} termina em ${dataBR(p.fim)}. Gostaria de saber se você pretende renovar, para já prepararmos a papelada.`,
    '',
    'Obrigado!',
  ].join('\n');
}
