// Informe de rendimentos anual: o que o proprietário recebeu de aluguel no ano (para a declaração
// de imposto de renda) e o que o inquilino pagou. Leitura pura sobre o banco, pelo regime de caixa:
// cada valor conta no mês em que o inquilino pagou, não no mês do aluguel.

import type { Centavos } from '../lib/format';
import type { ISODate } from '../lib/dates';
import { imovel, indice, parcelaDoMes, pessoa, repasseDaParcela } from './selectors';
import type { Contrato, Database, Id, Imovel, Mes, Pessoa } from './types';

export interface ValoresDoInforme {
  /** aluguel, multa e juros: o rendimento */
  aluguel: Centavos;
  /** condomínio, IPTU e cobranças avulsas que passam direto: reembolso, não é aluguel */
  encargos: Centavos;
  /** taxa de administração descontada */
  taxa: Centavos;
}

export interface MesDoInforme extends ValoresDoInforme {
  mes: Mes;
}

export interface InformeDoContrato {
  contrato: Contrato;
  imovel?: Imovel;
  inquilino?: Pessoa;
  proprietario?: Pessoa;
  /** os 12 meses do ano, janeiro a dezembro */
  meses: MesDoInforme[];
  total: ValoresDoInforme;
}

export interface Informe {
  ano: number;
  contratos: InformeDoContrato[];
  total: ValoresDoInforme;
}

const zero = (): ValoresDoInforme => ({ aluguel: 0, encargos: 0, taxa: 0 });

function somar(a: ValoresDoInforme, b: ValoresDoInforme): ValoresDoInforme {
  return { aluguel: a.aluguel + b.aluguel, encargos: a.encargos + b.encargos, taxa: a.taxa + b.taxa };
}

/** Líquido do proprietário: o que entrou menos a taxa. */
export const liquido = (v: ValoresDoInforme): Centavos => v.aluguel + v.encargos - v.taxa;

/** Total que o inquilino pagou. */
export const pago = (v: ValoresDoInforme): Centavos => v.aluguel + v.encargos;

/** Ano que faz sentido abrir: até maio, o informe é do ano anterior (época da declaração). */
export function anoDoInforme(hoje: ISODate): number {
  const ano = Number(hoje.slice(0, 4));
  return Number(hoje.slice(5, 7)) <= 5 ? ano - 1 : ano;
}

/**
 * Um contrato no ano. Cada parcela é dividida em aluguel, encargos e taxa (como no repasse) e
 * espalhada pelos pagamentos dela na proporção do valor de cada um; só entram os pagamentos
 * feitos dentro do ano. O arredondamento é acumulado, para a soma bater com a parcela.
 */
export function informeDoContrato(db: Database, c: Contrato, ano: number, hoje: ISODate): InformeDoContrato {
  const meses: MesDoInforme[] = Array.from({ length: 12 }, (_, i) => ({ mes: `${ano}-${String(i + 1).padStart(2, '0')}`, ...zero() }));
  const doAno = (data: ISODate) => data.startsWith(`${ano}-`);
  const pagamentos = indice(db).pagamentos.get(c.id) ?? [];
  const refs = [...new Set(pagamentos.filter((p) => doAno(p.data)).map((p) => p.ref))].sort();

  for (const ref of refs) {
    const parcela = parcelaDoMes(db, c, ref, hoje);
    if (!parcela || parcela.recebido <= 0) continue;
    const r = repasseDaParcela(db, c, parcela);
    const partes: ValoresDoInforme = { aluguel: r.recebido - r.repasseDireto, encargos: r.repasseDireto, taxa: r.taxa };
    const daParcela = pagamentos.filter((p) => p.ref === ref).sort((a, b) => a.data.localeCompare(b.data) || a.criadoEm.localeCompare(b.criadoEm));
    let acumulado = 0;
    const antes = zero();
    for (const p of daParcela) {
      acumulado += p.valor;
      const fracao = Math.min(1, acumulado / parcela.recebido);
      // arredonda o aluguel e tira os encargos do que de fato entrou, para a soma bater com o dinheiro
      const aluguel = Math.round(partes.aluguel * fracao);
      const ate: ValoresDoInforme = {
        aluguel,
        encargos: Math.min(acumulado, parcela.recebido) - aluguel,
        taxa: Math.round(partes.taxa * fracao),
      };
      if (doAno(p.data)) {
        const m = meses[Number(p.data.slice(5, 7)) - 1];
        m.aluguel += ate.aluguel - antes.aluguel;
        m.encargos += ate.encargos - antes.encargos;
        m.taxa += ate.taxa - antes.taxa;
      }
      Object.assign(antes, ate);
    }
  }

  const im = imovel(db, c.imovelId);
  return {
    contrato: c,
    imovel: im,
    inquilino: pessoa(db, c.inquilinoId),
    proprietario: pessoa(db, im?.proprietarioId),
    meses,
    total: meses.reduce<ValoresDoInforme>((t, m) => somar(t, m), zero()),
  };
}

function juntar(db: Database, contratos: Contrato[], ano: number, hoje: ISODate): Informe {
  const lista = contratos
    .map((c) => informeDoContrato(db, c, ano, hoje))
    .filter((i) => pago(i.total) > 0)
    .sort((a, b) => (a.imovel?.apelido ?? '').localeCompare(b.imovel?.apelido ?? '', 'pt-BR') || a.contrato.inicio.localeCompare(b.contrato.inicio));
  return { ano, contratos: lista, total: lista.reduce<ValoresDoInforme>((t, i) => somar(t, i.total), zero()) };
}

/** Tudo o que o proprietário recebeu no ano, imóvel por imóvel. */
export function informeDoProprietario(db: Database, proprietarioId: Id, ano: number, hoje: ISODate): Informe {
  const ix = indice(db);
  const imoveis = db.imoveis.filter((i) => i.proprietarioId === proprietarioId);
  return juntar(db, imoveis.flatMap((i) => ix.contratosDoImovel.get(i.id) ?? []), ano, hoje);
}

/** Tudo o que o inquilino pagou no ano, contrato por contrato. */
export function informeDoInquilino(db: Database, inquilinoId: Id, ano: number, hoje: ISODate): Informe {
  return juntar(db, db.contratos.filter((c) => c.inquilinoId === inquilinoId), ano, hoje);
}

/** Proprietários que receberam alguma coisa no ano (para imprimir todos os informes de uma vez). */
export function proprietariosComRendimento(db: Database, ano: number, hoje: ISODate): { dono: Pessoa; informe: Informe }[] {
  return db.pessoas
    .filter((p) => p.papeis.includes('proprietario'))
    .map((dono) => ({ dono, informe: informeDoProprietario(db, dono.id, ano, hoje) }))
    .filter((x) => x.informe.contratos.length > 0)
    .sort((a, b) => a.dono.nome.localeCompare(b.dono.nome, 'pt-BR'));
}
