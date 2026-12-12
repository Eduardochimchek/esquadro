// QA rodada 3 (código novo dos commits 9088db3 e e8bbe04). Cada teste descreve o ESPERADO; se falha, é bug.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bancoVazio, definirBancoParaTeste, getDb, normalizar } from './store';
import { salvarContrato, salvarPessoa, registrarPagamento, type ContratoEntrada } from './actions';
import { aluguelVigente, encargosMensais, fimDoPrazo, parcelaDoMes, parcelasDoContrato, parcelasEmAtraso, primeiroVencimentoPadrao, repasseDaParcela } from './selectors';
import { informeDoProprietario } from './informe';
import type { Contrato, Database, Pagamento } from './types';
import { criarXlsx, lerXlsx } from '../lib/xlsx';
import { parseMoeda } from '../lib/format';
import { lerPlanilha, planejarImportacao } from '../planilha/importar';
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
  id: `pgr3${++seq}`,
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

const importar = async (atual: Database, arquivo: Uint8Array) => planejarImportacao(atual, lerPlanilha(await lerXlsx(arquivo)), HOJE);
const exportar = (db: Database) => criarXlsx(abasParaExportar(comCodigos(db), HOJE));
const CON = { codigo: 'CON-001', imovel: 'Casa Azul', inquilino: 'Ana Inquilina', inicio: '10/01/2026', prazoMeses: 30, aluguelAtual: 1500, diaVencimento: 10 };
const meses = (de: number, ate: number, ano = 2026) => Array.from({ length: ate - de + 1 }, (_, i) => `${ano}-${String(de + i).padStart(2, '0')}`);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 11, 10, 0, 0));
  definirBancoParaTeste(base());
});

describe('R3: encargos e planilha', () => {
  it('D1 ida e volta no MESMO banco com os dados de exemplo não muda o que é cobrado (IPTU (10x) dobra)', async () => {
    const { bancoDeExemplo } = await import('./exemplo');
    const db = comCodigos(bancoDeExemplo(HOJE));
    const plano = await importar(db, criarXlsx(abasParaExportar(db, HOJE)));
    expect(plano.erros).toEqual([]);
    const cobrado = (d: Database) => d.contratos.map((c) => `${c.codigo} ${encargosMensais(c, '2026-12')}`).sort();
    expect(cobrado(plano.db)).toEqual(cobrado(db)); // atual: o contrato com "IPTU (10x)" passa a cobrar IPTU duas vezes
    const atrasos = (d: Database) => parcelasEmAtraso(d, HOJE).map((l) => `${l.contrato.codigo} ${l.parcela.ref} ${l.parcela.saldo}`).sort();
    expect(atrasos(plano.db)).toEqual(atrasos(db));
  });

  it('D1b encargo com nome diferente de "Condomínio" (ex.: "Condomínio do Ed. Sol") é cobrado em dobro depois da ida e volta', async () => {
    const db = base();
    db.contratos.push(contrato({ encargos: [{ id: 'e1', descricao: 'Condomínio do Ed. Sol', valor: 30000 }] }));
    const comCod = comCodigos(db);
    const plano = await importar(comCod, criarXlsx(abasParaExportar(comCod, HOJE)));
    expect(encargosMensais(plano.db.contratos[0], '2026-12')).toBe(30000); // atual: 60000
  });

  it('D2 planilha com IPTU e condomínio em branco apaga o condomínio do sistema ("em branco fica o que estava")', async () => {
    const db = base();
    db.contratos.push(contrato({ encargos: [{ id: 'e1', descricao: 'Condomínio', valor: 30000 }] }));
    const plano = await importar(db, planilha({ contratos: [{ ...CON, emDiaAte: '11/2026', iptu: 50 }] }));
    expect(plano.erros).toEqual([]);
    expect(encargosMensais(plano.db.contratos[0], '2026-12')).toBe(35000); // atual: 5000 (condomínio sumiu)
  });

  it('D3 trocar o condomínio no mês em que o aluguel já foi pago reabre esse mês (vira atraso)', () => {
    const { id: _i, fim: _f, primeiroVencimento: _p, reajustes: _r, criadoEm: _c, codigo: _co, ...resto } = contrato({ encargos: [{ id: 'e1', descricao: 'Condomínio', valor: 30000 }] });
    const entrada: ContratoEntrada = { ...resto, emDiaAte: '2026-10' };
    const c = salvarContrato(entrada);
    registrarPagamento({ contratoId: c.id, ref: '2026-11', data: '2026-11-10', valor: 180000, multa: 0, juros: 0, desconto: 0, forma: 'PIX' });
    registrarPagamento({ contratoId: c.id, ref: '2026-12', data: '2026-12-10', valor: 180000, multa: 0, juros: 0, desconto: 0, forma: 'PIX' });
    salvarContrato({ ...entrada, id: c.id, encargos: [{ id: 'e1', descricao: 'Condomínio', valor: 35000 }] });
    const depois = getDb().contratos.find((x) => x.id === c.id)!;
    expect(parcelaDoMes(getDb(), depois, '2026-12', HOJE)!.status).toBe('pago'); // atual: 'atrasado' (falta 50)
  });

  it('D3b mesmo caso pela planilha (condomínio novo vale do mês de hoje, mesmo já pago)', async () => {
    const db = base();
    db.contratos.push(contrato({ emDiaAte: '2026-10', encargos: [{ id: 'e1', descricao: 'Condomínio', valor: 30000 }] }));
    db.pagamentos.push(pg('2026-11', '2026-11-10', 180000), pg('2026-12', '2026-12-10', 180000));
    const plano = await importar(db, planilha({ contratos: [{ ...CON, emDiaAte: '10/2026', condominio: 350 }] }));
    expect(parcelaDoMes(plano.db, plano.db.contratos[0], '2026-12', HOJE)!.status).toBe('pago'); // atual: 'atrasado'
  });
});

describe('R3: reajuste pela planilha', () => {
  it('D4 contrato com reajuste registrado: na planilha exportada, mudar só o "Aluguel atual" reescreve os meses pagos desde o reajuste antigo', async () => {
    const db = base();
    db.contratos.push(
      contrato({
        inicio: '2025-01-10',
        aluguel: 140000,
        emDiaAte: '2026-01',
        reajustes: [{ id: 'r1', aPartirDe: '2026-02', valorAnterior: 140000, valorNovo: 150000, indice: 'IGP-M', percentual: 714, registradoEm: '' }],
      }),
    );
    for (const ref of meses(2, 11)) db.pagamentos.push(pg(ref, `${ref}-10`, 150000));
    // exatamente o que a exportação escreve, só com o aluguel atual trocado por 1600 (reajuste deste mês)
    const linha = { ...CON, inicio: '10/01/2025', aluguelInicial: 1400, aluguelAtual: 1600, ultimoReajuste: '02/2026', emDiaAte: '01/2026' };
    const plano = await importar(db, planilha({ contratos: [linha] }));
    const c = plano.db.contratos[0];
    expect(aluguelVigente(c, '2026-10')).toBe(150000); // atual: 160000
    expect(parcelaDoMes(plano.db, c, '2026-10', HOJE)!.status).toBe('pago'); // atual: 'atrasado'
  });

  it('D5 mesmo caso com "Último reajuste" vindo do reajusteBase (contrato que veio da planilha)', async () => {
    const db = base();
    db.contratos.push(contrato({ inicio: '2025-03-10', reajusteBase: '2026-03', emDiaAte: '2026-03' }));
    for (const ref of meses(4, 11)) db.pagamentos.push(pg(ref, `${ref}-10`, 150000));
    const linha = { ...CON, inicio: '10/03/2025', aluguelAtual: 1600, ultimoReajuste: '03/2026', emDiaAte: '03/2026' };
    const plano = await importar(db, planilha({ contratos: [linha] }));
    const c = plano.db.contratos[0];
    expect(parcelaDoMes(plano.db, c, '2026-10', HOJE)!.status).toBe('pago'); // atual: 'atrasado' (reajuste gravado a partir de 03/2026)
  });

  it('D6 (sondagem) contrato com menos de um ano e aluguel inicial diferente do atual: o atual vale hoje', async () => {
    const plano = await importar(base(), planilha({ contratos: [{ ...CON, inicio: '10/06/2026', aluguelInicial: 1400, aluguelAtual: 1500, emDiaAte: '11/2026' }] }));
    expect(aluguelVigente(plano.db.contratos[0], '2026-12')).toBe(150000); // atual: 140000 (reajuste jogado para 2027-07)
  });
});

describe('R3: contratos e pagamentos pela planilha', () => {
  it('D7 corrigir o início pela planilha esconde pagamento lançado na tela (a tela recusa, a planilha não)', async () => {
    const db = base();
    db.contratos.push(contrato({ emDiaAte: undefined }));
    db.pagamentos.push(pg('2026-02', '2026-02-10', 150000));
    const plano = await importar(db, planilha({ contratos: [{ ...CON, inicio: '10/03/2026', emDiaAte: 'Nenhum' }] }));
    const c = plano.db.contratos[0];
    const visivel = parcelasDoContrato(plano.db, c, HOJE, HOJE).some((p) => p.ref === '2026-02');
    expect(visivel || plano.erros.some((e) => e.aba === 'Contratos')).toBe(true); // atual: entra e o pagamento some
  });

  it('D8 correção de valor de pagamento lançado na tela com juros: juros contados duas vezes', async () => {
    const db = base();
    db.contratos.push(contrato({ emDiaAte: '2026-10' }));
    db.pagamentos.push(pg('2026-11', '2026-11-20', 162000, { multa: 10000, juros: 2000 }));
    // a exportação escreve "Multa e juros" = 120; a pessoa corrige o valor para 1600
    const plano = await importar(db, planilha({ contratos: [CON], pagamentos: [{ contrato: 'CON-001', mes: '11/2026', data: '20/11/2026', valor: 1600, multaJuros: 120, repassado: 'Não' }] }));
    const p = plano.db.pagamentos.find((x) => x.ref === '2026-11')!;
    expect(p.multa + p.juros).toBe(12000); // atual: 14000 (multa 120 da planilha + juros 20 que ficaram)
  });

  it('D9 desconto preenchido numa linha que já existe (mesmo valor) é ignorado', async () => {
    const db = base();
    db.contratos.push(contrato({ emDiaAte: '2026-09' }));
    db.pagamentos.push(pg('2026-10', '2026-10-10', 140000));
    const plano = await importar(db, planilha({ contratos: [CON], pagamentos: [{ contrato: 'CON-001', mes: '10/2026', data: '10/10/2026', valor: 1400, desconto: 100, repassado: 'Não' }] }));
    expect(parcelaDoMes(plano.db, plano.db.contratos[0], '2026-10', HOJE)!.status).toBe('pago'); // atual: 'atrasado'
  });

  it('D10 duas linhas no mesmo dia: a ordem das linhas faz "corrigir" o pagamento certo para o valor da outra', async () => {
    const db = base();
    db.contratos.push(contrato({ emDiaAte: '2026-09' }));
    db.pagamentos.push(pg('2026-10', '2026-10-10', 150000, { id: 'X' }));
    const linhas = [20000, 1500].map((v) => ({ contrato: 'CON-001', mes: '10/2026', data: '10/10/2026', valor: v === 20000 ? 200 : v, repassado: 'Não' }));
    const plano = await importar(db, planilha({ contratos: [CON], pagamentos: linhas }));
    expect(plano.db.pagamentos.find((p) => p.id === 'X')!.valor).toBe(150000); // atual: 20000
    expect(plano.avisos.some((a) => /corrigido/.test(a.texto))).toBe(false);
  });
});

describe('R3: taxa congelada no repasse', () => {
  it('D11 repasse criado pela planilha ("Já repassado" = Sim) não guarda a taxa: mudar a taxa reabre o mês', async () => {
    const plano = await importar(base(), planilha({ contratos: [CON], pagamentos: [{ contrato: 'CON-001', mes: '10/2026', data: '10/10/2026', valor: 1500, repassado: 'Sim' }] }));
    definirBancoParaTeste(plano.db);
    const dono = getDb().pessoas.find((p) => p.id === 'dono')!;
    salvarPessoa({ ...dono, taxaAdministracao: 800 });
    const c = getDb().contratos[0];
    expect(repasseDaParcela(getDb(), c, parcelaDoMes(getDb(), c, '2026-10', HOJE)!).pendente).toBe(0); // atual: 3000
  });

  it('D11b repasse gravado antes desta versão (sem taxaPct): mudar a taxa reabre o mês', () => {
    const db = base();
    db.contratos.push(contrato({ emDiaAte: '2026-09' }));
    db.pagamentos.push(pg('2026-10', '2026-10-10', 150000));
    db.repasses.push({ id: 'rp-velho', contratoId: 'c1', ref: '2026-10', data: '2026-10-15', valor: 135000, criadoEm: '' });
    // o banco antigo passa pela migração ao abrir (store.normalizar)
    definirBancoParaTeste(normalizar({ ...db, versao: 1 }));
    salvarPessoa({ ...getDb().pessoas.find((p) => p.id === 'dono')!, taxaAdministracao: 800 });
    const c = getDb().contratos[0];
    expect(repasseDaParcela(getDb(), c, parcelaDoMes(getDb(), c, '2026-10', HOJE)!).pendente).toBe(0); // atual: 3000
  });
});

describe('R3: exportar e importar de volta (repasses)', () => {
  // Limitação conhecida (docs/PLANILHA.md): a planilha marca o repasse por pagamento (Sim/Não), não guarda
  // o valor repassado nem a taxa usada. Repasse parcial que não bate com os pagamentos e taxa trocada depois
  // do repasse não sobrevivem a uma ida e volta para um banco VAZIO (no mesmo banco, os repasses ficam).
  it.skip('D12 repasse feito na tela que não bate com os pagamentos: o pendente muda na ida e volta', async () => {
    const db = base();
    db.contratos.push(contrato({ emDiaAte: '2026-10' }));
    db.pagamentos.push(pg('2026-11', '2026-11-10', 70000), pg('2026-11', '2026-11-20', 80000));
    db.repasses.push({ id: 'rp1', contratoId: 'c1', ref: '2026-11', data: '2026-11-25', valor: 100000, taxaPct: 1000, criadoEm: '' });
    const c0 = db.contratos[0];
    const antes = repasseDaParcela(db, c0, parcelaDoMes(db, c0, '2026-11', HOJE)!).pendente;
    expect(antes).toBe(35000);
    const plano = await importar(bancoVazio(), exportar(db));
    const c = plano.db.contratos[0];
    expect(repasseDaParcela(plano.db, c, parcelaDoMes(plano.db, c, '2026-11', HOJE)!).pendente).toBe(antes); // atual: 72000 (dono receberia 370 a mais)
  });

  it('D13 (passa) três pagamentos com centavos quebrados e repasse de dois deles: o pendente bate na ida e volta', async () => {
    const db = base();
    db.contratos.push(contrato({ emDiaAte: '2026-10', aluguel: 100001 }));
    db.pagamentos.push(pg('2026-11', '2026-11-05', 33333), pg('2026-11', '2026-11-10', 33334), pg('2026-11', '2026-11-15', 33334));
    const c0 = db.contratos[0];
    const rp0 = repasseDaParcela(db, c0, parcelaDoMes(db, c0, '2026-11', HOJE)!);
    // novo objeto: o índice dos seletores é guardado pela identidade do banco
    const db2: Database = { ...db, repasses: [...db.repasses, { id: 'rp1', contratoId: 'c1', ref: '2026-11', data: '2026-11-20', valor: Math.round((rp0.aRepassar * 66667) / 100001), taxaPct: 1000, criadoEm: '' }] };
    const antes = repasseDaParcela(db2, c0, parcelaDoMes(db2, c0, '2026-11', HOJE)!).pendente;
    expect(antes).toBe(30001);
    const plano = await importar(bancoVazio(), exportar(db2));
    const c = plano.db.contratos[0];
    expect(repasseDaParcela(plano.db, c, parcelaDoMes(plano.db, c, '2026-11', HOJE)!).pendente).toBe(antes);
  });

  it.skip('D14 taxa trocada depois do repasse: a ida e volta muda a taxa do informe dos meses já repassados', async () => {
    const db = base();
    db.contratos.push(contrato({ emDiaAte: '2026-09' }));
    db.pagamentos.push(pg('2026-10', '2026-10-10', 150000));
    db.repasses.push({ id: 'rp1', contratoId: 'c1', ref: '2026-10', data: '2026-10-15', valor: 135000, taxaPct: 1000, criadoEm: '' });
    db.pessoas[0] = { ...db.pessoas[0], taxaAdministracao: 800 };
    const antes = informeDoProprietario(db, 'dono', 2026, HOJE).total.taxa;
    expect(antes).toBe(15000);
    const plano = await importar(bancoVazio(), exportar(db));
    const dono = plano.db.pessoas.find((p) => p.papeis.includes('proprietario'))!;
    expect(informeDoProprietario(plano.db, dono.id, 2026, HOJE).total.taxa).toBe(antes); // atual: 12000
  });
});

describe('R3: parseMoeda nos campos da tela', () => {
  it('D15 o que se digita nos campos de dinheiro', () => {
    expect(parseMoeda('1.850,50')).toBe(185050);
    expect(parseMoeda('1850')).toBe(185000);
    expect(parseMoeda('0,5')).toBe(50);
    expect(parseMoeda('1.5')).toBe(150);
    expect(parseMoeda('10.000')).toBe(1000000);
    expect(parseMoeda('-')).toBe(0);
    expect(parseMoeda('1.500')).toBe(150000); // apagou o ",00" do campo preenchido
    expect(parseMoeda('12.345.678,90')).toBe(1234567890);
    expect(parseMoeda('-1.850,50')).toBe(-185050);
    expect(parseMoeda('R$ 1.850,50')).toBe(185050);
    expect(parseMoeda('1.850,')).toBe(185000);
    expect(parseMoeda(',50')).toBe(50);
  });
});

describe('R3: sondagens que devem passar (multa e juros depois de pagamento parcial)', () => {
  it('E1 três pagamentos em atraso aceitando a sugestão: multa total 10% do que venceu e juros só sobre o que faltava', async () => {
    const { encargosDeAtraso } = await import('./selectors');
    let db = base();
    db.contratos.push(contrato({ emDiaAte: '2026-10' }));
    const c = db.contratos[0];
    const pagar = (data: string, principal: number) => {
      const p = parcelaDoMes(db, c, '2026-11', HOJE)!;
      const a = encargosDeAtraso(c, p, data);
      db = { ...db, pagamentos: [...db.pagamentos, pg('2026-11', data, principal + a.multa + a.juros, { multa: a.multa, juros: a.juros })] };
      return a;
    };
    const a1 = pagar('2026-11-20', 50000); // 10 dias sobre 1500
    const a2 = pagar('2026-11-30', 50000); // 10 dias sobre 1000
    const a3 = pagar('2026-12-10', 50000); // 10 dias sobre 500
    expect(a1.multa + a2.multa + a3.multa).toBe(15000);
    expect([a1.juros, a2.juros, a3.juros]).toEqual([500, 333, 167]);
    expect(parcelaDoMes(db, c, '2026-11', HOJE)!.status).toBe('pago');
  });

  it('E2 pagamento parcial antes do vencimento e o resto em atraso: multa só sobre o resto', async () => {
    const { encargosDeAtraso } = await import('./selectors');
    let db = base();
    db.contratos.push(contrato({ emDiaAte: '2026-10' }));
    const c = db.contratos[0];
    db = { ...db, pagamentos: [pg('2026-11', '2026-11-05', 100000)] };
    const a = encargosDeAtraso(c, parcelaDoMes(db, c, '2026-11', HOJE)!, '2026-11-20');
    expect(a.multa).toBe(5000);
    db = { ...db, pagamentos: [...db.pagamentos, pg('2026-11', '2026-11-20', 20000 + a.multa, { multa: a.multa })] };
    expect(encargosDeAtraso(c, parcelaDoMes(db, c, '2026-11', HOJE)!, '2026-11-25').multa).toBe(0);
  });
});
