// Bugs achados na revisão de QA (dez/2026). Cada teste descreve o comportamento esperado.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bancoVazio, definirBancoParaTeste, getDb } from './store';
import { renovarContrato, salvarContrato, salvarPessoa, registrarPagamento, registrarRepasses, lancarAvulso, type ContratoEntrada } from './actions';
import {
  aluguelVigente,
  contratoAtualDoImovel,
  encargosDeAtraso,
  fimDoPrazo,
  parcelaDoMes,
  parcelasDoContrato,
  primeiroVencimentoPadrao,
  reajusteDaVez,
  repasseDaParcela,
} from './selectors';
import { informeDoContrato, informeDoInquilino, pago } from './informe';
import type { Contrato, Database, Pagamento } from './types';
import { criarXlsx, lerXlsx } from '../lib/xlsx';
import { converterData, converterDinheiro, lerPlanilha, planejarImportacao } from '../planilha/importar';
import { abasParaExportar, comCodigos } from '../planilha/exportar';
import { MODELO } from '../planilha/modelo';

const HOJE = '2026-12-11';

function base(): Database {
  const db = bancoVazio();
  db.configurado = true;
  db.pessoas.push(
    { id: 'dono', papeis: ['proprietario'], tipo: 'PF', nome: 'Dono Ficticio', taxaAdministracao: 1000, criadoEm: '' },
    { id: 'inq', papeis: ['inquilino'], tipo: 'PF', nome: 'Ana Inquilina', documento: '52998224725', criadoEm: '' },
  );
  db.imoveis.push({ id: 'casa', apelido: 'Casa Azul', tipo: 'Casa', finalidade: 'residencial', endereco: { logradouro: 'Rua A', numero: '1' }, proprietarioId: 'dono', fotos: [], criadoEm: '' });
  return db;
}

function contrato(extra: Partial<Contrato> = {}): Contrato {
  const inicio = extra.inicio ?? '2026-01-10';
  const prazoMeses = extra.prazoMeses ?? 30;
  const dia = extra.diaVencimento ?? 10;
  return {
    id: 'c1',
    codigo: 'CON-001',
    imovelId: 'casa',
    inquilinoId: 'inq',
    fiadorIds: [],
    finalidade: 'residencial',
    inicio,
    prazoMeses,
    fim: fimDoPrazo(inicio, prazoMeses),
    aluguel: 150000,
    diaVencimento: dia,
    primeiroVencimento: primeiroVencimentoPadrao(inicio, dia),
    indice: 'IGP-M',
    garantia: 'nenhuma',
    multaAtraso: 1000,
    jurosMes: 100,
    multaRescisoria: 3,
    encargos: [],
    reajustes: [],
    criadoEm: '',
    ...extra,
  };
}

let seq = 0;
const pg = (ref: string, data: string, valor: number, extra: Partial<Pagamento> = {}): Pagamento => ({
  id: `pgqa${++seq}`,
  contratoId: 'c1',
  ref,
  data,
  valor,
  multa: 0,
  juros: 0,
  desconto: 0,
  forma: 'PIX',
  criadoEm: `2026-01-01T00:00:${String(seq % 60).padStart(2, '0')}`,
  ...extra,
});

function planilha(dados: Partial<Record<string, Record<string, string | number | null>[]>>) {
  return criarXlsx(
    MODELO.abas.map((aba) => ({
      nome: aba.nome,
      colunas: aba.colunas.map((c) => ({ titulo: c.titulo, formato: c.tipo === 'data' ? ('data' as const) : undefined })),
      linhas: [aba.colunas.map((_, i) => (i === 0 ? 'Dica' : 'dica')), ...(dados[aba.chave] ?? []).map((l) => aba.colunas.map((c) => l[c.chave] ?? null))],
    })),
  );
}

const importar = async (atual: Database, arquivo: Uint8Array | Blob | ArrayBuffer) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  planejarImportacao(atual, lerPlanilha(await lerXlsx(arquivo as any)), HOJE);

const exportar = (db: Database) => criarXlsx(abasParaExportar(comCodigos(db), HOJE));

const CON = { codigo: 'CON-001', imovel: 'Casa Azul', inquilino: 'Ana Inquilina', inicio: '10/01/2026', prazoMeses: 30, aluguelAtual: 1500, diaVencimento: 10 };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 11, 10, 0, 0));
  definirBancoParaTeste(base());
});

describe('QA: importação, reajuste sem "Último reajuste"', () => {
  it('B1 aniversário nos próximos 45 dias: o valor atual da planilha deve valer já no mês corrente', async () => {
    // contrato de 15/01/2025: reajuste real em jan/2026 (vale do vencimento de fev/2026). Aniversário seguinte 15/01/2027 cai no horizonte de 45 dias.
    const arquivo = planilha({
      contratos: [{ ...CON, inicio: '15/01/2025', diaVencimento: 15, aluguelInicial: 1000, aluguelAtual: 1100, emDiaAte: '11/2026' }],
    });
    const plano = await importar(base(), arquivo);
    expect(plano.erros).toEqual([]);
    const c = plano.db.contratos[0];
    expect(aluguelVigente(c, '2026-12')).toBe(110000); // atual: 100000 (reajuste gravado só a partir de 2027-02)
  });
});

describe('QA: "Já repassado ao dono"', () => {
  it('B2 dois pagamentos no mesmo mês, um Sim e outro Não: só o do Sim vira repasse', async () => {
    const arquivo = planilha({
      contratos: [CON],
      pagamentos: [
        { contrato: 'CON-001', mes: '10/2026', data: '10/10/2026', valor: 700, repassado: 'Sim' },
        { contrato: 'CON-001', mes: '10/2026', data: '20/10/2026', valor: 800, repassado: 'Não' },
      ],
    });
    const plano = await importar(base(), arquivo);
    expect(plano.erros).toEqual([]);
    const c = plano.db.contratos[0];
    const r = repasseDaParcela(plano.db, c, parcelaDoMes(plano.db, c, '2026-10', HOJE)!);
    // 700 líquido de 10% = 630 repassado; 800 - 80 = 720 ainda pendente
    expect(r.repassado).toBe(63000); // atual: 135000
    expect(r.pendente).toBe(72000); // atual: 0
  });

  it('B2b pagamento novo "Sim" numa parcela que já tem pagamento lançado na tela e não repassado', async () => {
    const db = base();
    db.contratos.push(contrato());
    db.pagamentos.push(pg('2026-10', '2026-10-10', 80000)); // pago na tela, ainda não repassado
    const arquivo = planilha({ contratos: [CON], pagamentos: [{ contrato: 'CON-001', mes: '10/2026', data: '20/10/2026', valor: 700, repassado: 'Sim' }] });
    const plano = await importar(db, arquivo);
    expect(plano.erros).toEqual([]);
    const c = plano.db.contratos[0];
    const r = repasseDaParcela(plano.db, c, parcelaDoMes(plano.db, c, '2026-10', HOJE)!);
    expect(r.pendente).toBe(72000); // os 800 da tela continuam para repassar; atual: 0
  });
});

describe('QA: pagamentos na planilha', () => {
  it('B3 dois pagamentos iguais (mesmo dia, mesmo valor) na mesma planilha entram os dois', async () => {
    const arquivo = planilha({
      contratos: [CON],
      pagamentos: [
        { contrato: 'CON-001', mes: '11/2026', data: '10/11/2026', valor: 750, repassado: 'Não' },
        { contrato: 'CON-001', mes: '11/2026', data: '10/11/2026', valor: 750, repassado: 'Não' },
      ],
    });
    const plano = await importar(base(), arquivo);
    expect(plano.db.pagamentos).toHaveLength(2); // atual: 1 (segundo é tratado como "já existe")
  });

  it('B4 corrigir o valor de um pagamento e subir de novo não deve duplicar', async () => {
    const linha = { contrato: 'CON-001', mes: '10/2026', data: '10/10/2026', repassado: 'Sim' };
    const primeira = await importar(base(), planilha({ contratos: [CON], pagamentos: [{ ...linha, valor: 1550 }] }));
    const segunda = await importar(primeira.db, planilha({ contratos: [CON], pagamentos: [{ ...linha, valor: 1500 }] }));
    expect(segunda.db.pagamentos).toHaveLength(1); // atual: 2 (recebido 3050)
  });

  it('B5 pagamento com "Mês do aluguel" antes do 1º vencimento é aceito sem erro e some de tudo', async () => {
    // início 10/01/2026 -> 1º vencimento 10/02/2026; a pessoa escreve "01/2026" (mês de uso)
    const arquivo = planilha({ contratos: [{ ...CON, emDiaAte: 'Nenhum' }], pagamentos: [{ contrato: 'CON-001', mes: '01/2026', data: '10/01/2026', valor: 1500, repassado: 'Não' }] });
    const plano = await importar(base(), arquivo);
    const c = plano.db.contratos[0];
    const visivel = parcelasDoContrato(plano.db, c, HOJE, HOJE).some((p) => p.ref === '2026-01');
    const avisado = [...plano.erros, ...plano.avisos].some((p) => p.aba === 'Pagamentos' && p.linha != null);
    expect(visivel || avisado).toBe(true);
    expect(plano.erros.find((e) => e.aba === 'Pagamentos')?.texto).toMatch(/antes do 1º vencimento/);
    expect(plano.db.pagamentos).toHaveLength(0);
    expect(pago(informeDoContrato(plano.db, c, 2026, HOJE).total)).toBe(0);
  });
});

describe('QA: conversões', () => {
  it('B6 valor em texto com ponto de milhar', () => {
    expect(converterDinheiro('1.850')).toBe(185000); // atual: 185
    expect(converterDinheiro('R$ 1.850')).toBe(185000); // atual: 185
    expect(converterDinheiro('1,850.00')).toBe(185000); // atual: 185
  });

  it('B7 percentual absurdo na planilha é aceito (multa 1000%, taxa 150%)', async () => {
    const arquivo = planilha({ contratos: [{ ...CON, multaAtraso: 1000, taxaAdministracao: 150 }] });
    const plano = await importar(base(), arquivo);
    const erroOuAviso = [...plano.erros, ...plano.avisos].some((p) => p.aba === 'Contratos' && p.linha != null);
    expect(erroOuAviso).toBe(true); // atual: entra sem aviso
  });

  it('B7b com taxa 150% importada, o repasse fica negativo', async () => {
    const arquivo = planilha({
      contratos: [{ ...CON, taxaAdministracao: 150 }],
      pagamentos: [{ contrato: 'CON-001', mes: '12/2026', data: '10/12/2026', valor: 1500, repassado: 'Não' }],
    });
    const plano = await importar(base(), arquivo);
    // o contrato com taxa de 150% fica de fora (com erro), e o pagamento dele também
    expect(plano.db.contratos).toHaveLength(0);
    expect(plano.erros.find((e) => e.aba === 'Contratos')?.texto).toMatch(/taxa de administração/);
  });

  it('B8 data ISO que não existe (30/02) é recusada', () => {
    expect(() => converterData('2026-02-30')).toThrow(); // atual: aceita '2026-02-30'
  });
});

describe('QA: multa uma vez', () => {
  it('B9 depois de um pagamento parcial com a multa cheia, a sugestão não cobra multa de novo', () => {
    const db = base();
    db.contratos.push(contrato());
    // venceu 10/11; em 20/11 pagou 1000 com a multa sugerida sobre o saldo todo (150) e juros (5)
    const c = db.contratos[0];
    const antes = parcelaDoMes(db, c, '2026-11', HOJE)!;
    const sug1 = encargosDeAtraso(c, antes, '2026-11-20');
    expect(sug1.multa).toBe(15000);
    db.pagamentos.push(pg('2026-11', '2026-11-20', 100000, { multa: sug1.multa, juros: sug1.juros }));
    const db2 = { ...db };
    const depois = parcelaDoMes(db2, c, '2026-11', HOJE)!;
    const sug2 = encargosDeAtraso(c, depois, '2026-11-25');
    expect(depois.multaPaga + sug2.multa).toBeLessThanOrEqual(15000); // atual: 15000 + 6550
  });
});

describe('QA: exportar e importar de volta', () => {
  it('B10 desconto concedido some na ida e volta (parcela quitada vira atraso)', async () => {
    const db = base();
    db.contratos.push(contrato());
    db.pagamentos.push(pg('2026-10', '2026-10-10', 140000, { desconto: 10000 }));
    expect(parcelaDoMes(db, db.contratos[0], '2026-10', HOJE)!.status).toBe('pago');
    const plano = await importar(bancoVazio(), exportar(db));
    const c = plano.db.contratos[0];
    expect(parcelaDoMes(plano.db, c, '2026-10', HOJE)!.status).toBe('pago'); // atual: 'atrasado' (falta 100)
  });

  it('B11 reajuste futuro já registrado: ida e volta no MESMO banco apaga o reajuste futuro', async () => {
    const db = base();
    db.contratos.push(
      contrato({
        inicio: '2025-01-10',
        aluguel: 140000,
        reajustes: [
          { id: 'r1', aPartirDe: '2026-02', valorAnterior: 140000, valorNovo: 150000, indice: 'IGP-M', percentual: 714, registradoEm: '' },
          { id: 'r2', aPartirDe: '2027-02', valorAnterior: 150000, valorNovo: 160000, indice: 'IGP-M', percentual: 667, registradoEm: '' },
        ],
      }),
    );
    const comCod = comCodigos(db);
    const plano = await importar(comCod, criarXlsx(abasParaExportar(comCod, HOJE)));
    const c = plano.db.contratos[0];
    expect(aluguelVigente(c, '2026-12')).toBe(150000);
    expect(aluguelVigente(c, '2027-02')).toBe(160000); // atual: 150000 (o reajuste de fev/2027 foi substituído)
  });

  it('B11b mesmo caso em banco vazio (outro computador): o mês atual volta ao aluguel inicial', async () => {
    const db = base();
    db.contratos.push(
      contrato({
        inicio: '2025-01-10',
        aluguel: 140000,
        reajustes: [
          { id: 'r1', aPartirDe: '2026-02', valorAnterior: 140000, valorNovo: 150000, indice: 'IGP-M', percentual: 714, registradoEm: '' },
          { id: 'r2', aPartirDe: '2027-02', valorAnterior: 150000, valorNovo: 160000, indice: 'IGP-M', percentual: 667, registradoEm: '' },
        ],
      }),
    );
    const plano = await importar(bancoVazio(), exportar(db));
    expect(aluguelVigente(plano.db.contratos[0], '2026-12')).toBe(150000); // atual: 140000
  });

  it('B12 reimportar planilha antiga reabre contrato encerrado na tela e apaga dados de garantia', async () => {
    const arquivo = planilha({ contratos: [CON] });
    const primeira = await importar(base(), arquivo);
    const db = { ...primeira.db, contratos: primeira.db.contratos.map((c) => ({ ...c, encerradoEm: '2026-11-30', garantiaVence: '2027-06-30', seguroIncendioVence: '2027-03-01' })) };
    const segunda = await importar(db, arquivo);
    const c = segunda.db.contratos[0];
    expect(c.encerradoEm).toBe('2026-11-30'); // atual: undefined
    expect(c.seguroIncendioVence).toBe('2027-03-01'); // atual: undefined
  });
});

describe('QA: informe de rendimentos', () => {
  it('B13 meio centavo: o que conta em cada ano tem de bater com o que foi pago no ano', () => {
    const db = base();
    db.contratos.push(contrato({ inicio: '2025-11-10', aluguel: 100001, encargos: [{ id: 'e', descricao: 'Condomínio', valor: 99999 }] }));
    db.pagamentos.push(pg('2025-12', '2025-12-20', 100000), pg('2025-12', '2026-01-05', 100000));
    const i2025 = informeDoInquilino(db, 'inq', 2025, HOJE);
    const i2026 = informeDoInquilino(db, 'inq', 2026, HOJE);
    expect(pago(i2025.total)).toBe(100000); // atual: 100001
    expect(pago(i2026.total)).toBe(100000); // atual: 99999
  });
});

describe('QA: ações', () => {
  const entrada = (extra: Partial<ContratoEntrada> = {}): ContratoEntrada => {
    const { id: _i, fim: _f, primeiroVencimento: _p, reajustes: _r, criadoEm: _c, codigo: _co, ...resto } = contrato({ prazoMeses: 12 });
    return { ...resto, ...extra };
  };

  it('B14 renovar contrato com término combinado (diferente do calculado) encolhe o prazo', () => {
    const c = salvarContrato(entrada({ fim: '2027-03-31' }));
    renovarContrato(c.id, 12);
    const depois = getDb().contratos.find((x) => x.id === c.id)!;
    expect(depois.fim >= '2028-03-30').toBe(true); // atual: '2028-01-09' (antes do novo prazo combinado)
  });

  it('B15 editar o início de um contrato com pagamento esconde o pagamento sem avisar', () => {
    const c = salvarContrato(entrada());
    registrarPagamento({ contratoId: c.id, ref: '2026-02', data: '2026-02-10', valor: 150000, multa: 0, juros: 0, desconto: 0, forma: 'PIX' });
    let erro: unknown;
    try {
      salvarContrato({ ...entrada({ inicio: '2026-03-10' }), id: c.id });
    } catch (e) {
      erro = e;
    }
    const depois = getDb().contratos.find((x) => x.id === c.id)!;
    const visivel = parcelasDoContrato(getDb(), depois, HOJE, HOJE).some((p) => p.ref === '2026-02');
    expect(!!erro || visivel).toBe(true); // atual: salva e o pagamento de fev some das parcelas e do informe
  });
});

describe('QA: rodada 2', () => {
  const entrada = (extra: Partial<ContratoEntrada> = {}): ContratoEntrada => {
    const { id: _i, fim: _f, primeiroVencimento: _p, reajustes: _r, criadoEm: _c, codigo: _co, ...resto } = contrato({ prazoMeses: 30 });
    return { ...resto, ...extra };
  };

  it('B1b mesmo caso do B1: o alerta do reajuste de jan/2027 (que ainda não foi feito) some', async () => {
    const arquivo = planilha({
      contratos: [{ ...CON, inicio: '15/01/2025', diaVencimento: 15, aluguelInicial: 1000, aluguelAtual: 1100, emDiaAte: '11/2026' }],
    });
    const plano = await importar(base(), arquivo);
    const rj = reajusteDaVez(plano.db.contratos[0], HOJE)!;
    expect(rj.aniversario).toBe('2027-01-15');
    expect(rj.feito).toBe(false); // atual: true (reajusteBase gravado como 2027-01)
  });

  it('C1 mudar o condomínio do contrato reescreve os meses já pagos (viram atraso)', () => {
    const c = salvarContrato(entrada({ encargos: [{ id: 'e1', descricao: 'Condomínio', valor: 30000 }] }));
    for (const ref of ['2026-10', '2026-11']) registrarPagamento({ contratoId: c.id, ref, data: `${ref}-10`, valor: 180000, multa: 0, juros: 0, desconto: 0, forma: 'PIX' });
    expect(parcelaDoMes(getDb(), c, '2026-10', HOJE)!.status).toBe('pago');
    salvarContrato({ ...entrada({ encargos: [{ id: 'e1', descricao: 'Condomínio', valor: 35000 }] }), id: c.id }); // condomínio subiu a partir de agora
    const depois = getDb().contratos.find((x) => x.id === c.id)!;
    expect(parcelaDoMes(getDb(), depois, '2026-10', HOJE)!.status).toBe('pago'); // atual: 'atrasado' (falta 50)
  });

  it('C2 mudar a taxa do proprietário reabre repasse de todos os meses já repassados', () => {
    const c = salvarContrato(entrada());
    registrarPagamento({ contratoId: c.id, ref: '2026-10', data: '2026-10-10', valor: 150000, multa: 0, juros: 0, desconto: 0, forma: 'PIX' });
    registrarRepasses([{ contratoId: c.id, ref: '2026-10', valor: 135000 }], '2026-10-15');
    const dono = getDb().pessoas.find((p) => p.id === 'dono')!;
    salvarPessoa({ ...dono, taxaAdministracao: 800 }); // taxa nova combinada em dezembro
    const r = repasseDaParcela(getDb(), c, parcelaDoMes(getDb(), c, '2026-10', HOJE)!);
    expect(r.pendente).toBe(0); // atual: 3000 (pede para repassar de novo um mês já fechado)
  });

  it('C3 planilha: atualizar só o "Aluguel atual" (sem o inicial) muda o valor dos meses já pagos', async () => {
    const pagos = ['10', '11'].map((m) => ({ contrato: 'CON-001', mes: `${m}/2026`, data: `10/${m}/2026`, valor: 1500, repassado: 'Sim' }));
    const primeira = await importar(base(), planilha({ contratos: [{ ...CON, emDiaAte: '09/2026' }], pagamentos: pagos }));
    expect(parcelaDoMes(primeira.db, primeira.db.contratos[0], '2026-10', HOJE)!.status).toBe('pago');
    const segunda = await importar(primeira.db, planilha({ contratos: [{ ...CON, emDiaAte: '09/2026', aluguelAtual: 1600 }], pagamentos: pagos }));
    const c = segunda.db.contratos[0];
    expect(parcelaDoMes(segunda.db, c, '2026-10', HOJE)!.status).toBe('pago'); // atual: 'atrasado' (devido virou 1600)
  });

  it('C4 planilha: corrigir o início e reimportar mantém o 1º vencimento antigo (antes do novo início)', async () => {
    const primeira = await importar(base(), planilha({ contratos: [{ ...CON, emDiaAte: 'Nenhum' }] }));
    expect(primeira.db.contratos[0].primeiroVencimento).toBe('2026-02-10');
    const segunda = await importar(primeira.db, planilha({ contratos: [{ ...CON, inicio: '10/03/2026', emDiaAte: 'Nenhum' }] }));
    const c = segunda.db.contratos[0];
    expect(c.inicio).toBe('2026-03-10');
    expect(c.primeiroVencimento).toBe('2026-04-10'); // atual: '2026-02-10'
  });

  // pendente: cobranças avulsas ainda não vão para a planilha (precisa de uma aba nova)
  it.skip('C5 ida e volta da planilha perde cobrança avulsa negativa (abatimento) e o mês quitado vira atraso', async () => {
    const db = base();
    db.contratos.push(contrato());
    db.lancamentos.push({ id: 'l1', contratoId: 'c1', ref: '2026-10', descricao: 'Conserto descontado', valor: -20000, criadoEm: '' });
    db.pagamentos.push(pg('2026-10', '2026-10-10', 130000));
    expect(parcelaDoMes(db, db.contratos[0], '2026-10', HOJE)!.status).toBe('pago');
    const plano = await importar(bancoVazio(), exportar(db));
    expect(parcelaDoMes(plano.db, plano.db.contratos[0], '2026-10', HOJE)!.status).toBe('pago'); // atual: 'atrasado'
  });

  it('C6 repasse parcial feito na tela se perde na ida e volta (os dois pagamentos voltam como "Não")', async () => {
    const db = base();
    db.contratos.push(contrato());
    db.pagamentos.push(pg('2026-11', '2026-11-10', 70000), pg('2026-11', '2026-11-20', 80000));
    db.repasses.push({ id: 'rp1', contratoId: 'c1', ref: '2026-11', data: '2026-11-12', valor: 63000, criadoEm: '' });
    const antes = repasseDaParcela(db, db.contratos[0], parcelaDoMes(db, db.contratos[0], '2026-11', HOJE)!).pendente;
    const plano = await importar(bancoVazio(), exportar(db));
    const c = plano.db.contratos[0];
    expect(repasseDaParcela(plano.db, c, parcelaDoMes(plano.db, c, '2026-11', HOJE)!).pendente).toBe(antes); // atual: 135000 (antes 72000)
  });

  it('planilha antiga com "Ativo" não reabre contrato encerrado no sistema (e avisa)', async () => {
    const primeira = await importar(base(), planilha({ contratos: [CON] }));
    const db = { ...primeira.db, contratos: primeira.db.contratos.map((c) => ({ ...c, encerradoEm: '2026-11-30' })) };
    const segunda = await importar(db, planilha({ contratos: [{ ...CON, situacao: 'Ativo' }] }));
    expect(segunda.db.contratos[0].encerradoEm).toBe('2026-11-30');
    expect(segunda.avisos.some((a) => /continua encerrado/.test(a.texto))).toBe(true);
  });

  it('C3 o aumento vira reajuste deste mês, com aviso', async () => {
    const primeira = await importar(base(), planilha({ contratos: [{ ...CON, emDiaAte: '09/2026' }] }));
    const segunda = await importar(primeira.db, planilha({ contratos: [{ ...CON, emDiaAte: '09/2026', aluguelAtual: 1600 }] }));
    const c = segunda.db.contratos[0];
    expect([aluguelVigente(c, '2026-11'), aluguelVigente(c, '2026-12')]).toEqual([150000, 160000]);
    expect(segunda.avisos.some((a) => /registrado como reajuste a partir de dezembro de 2026/.test(a.texto))).toBe(true);
  });

  it('imóvel com contrato atual e outro assinado para começar depois: o atual é o que vale hoje', () => {
    const db = base();
    db.contratos.push(contrato({ id: 'atual', inicio: '2026-01-10', encerradoEm: '2027-01-09' }), contrato({ id: 'futuro', inicio: '2027-01-10' }));
    expect(contratoAtualDoImovel(db, 'casa', HOJE)?.id).toBe('atual');
  });

  it('C7 avulso lançado sem contrato válido ou com mês inválido é aceito', () => {
    expect(() => lancarAvulso('nao-existe', '2026-13', 'Teste', 1000)).toThrow(); // atual: grava
  });
});
