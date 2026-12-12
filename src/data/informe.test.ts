import { describe, expect, it } from 'vitest';
import { bancoVazio } from './store';
import { fimDoPrazo, primeiroVencimentoPadrao } from './selectors';
import { anoDoInforme, informeDoContrato, informeDoInquilino, informeDoProprietario, liquido, pago, proprietariosComRendimento } from './informe';
import type { Contrato, Database, Pagamento } from './types';

const HOJE = '2026-12-11';

function contrato(extra: Partial<Contrato> = {}): Contrato {
  const inicio = extra.inicio ?? '2025-11-10';
  return {
    id: 'c1',
    imovelId: 'casa',
    inquilinoId: 'inq',
    fiadorIds: [],
    finalidade: 'residencial',
    inicio,
    prazoMeses: 30,
    fim: fimDoPrazo(inicio, 30),
    aluguel: 100000,
    diaVencimento: 10,
    primeiroVencimento: primeiroVencimentoPadrao(inicio, 10),
    indice: 'IGP-M',
    garantia: 'nenhuma',
    multaAtraso: 1000,
    jurosMes: 100,
    multaRescisoria: 3,
    encargos: [{ id: 'e1', descricao: 'Condomínio', valor: 20000 }],
    reajustes: [],
    criadoEm: '',
    ...extra,
  };
}

let n = 0;
const pg = (ref: string, data: string, valor: number, extra: Partial<Pagamento> = {}): Pagamento => ({
  id: `pg${++n}`,
  contratoId: 'c1',
  ref,
  data,
  valor,
  multa: 0,
  juros: 0,
  desconto: 0,
  forma: 'PIX',
  criadoEm: `2026-01-01T00:00:${String(n % 60).padStart(2, '0')}`,
  ...extra,
});

function base(pagamentos: Pagamento[], extra: Partial<Contrato> = {}): Database {
  const db = bancoVazio();
  db.configurado = true;
  db.pessoas.push(
    { id: 'dono', papeis: ['proprietario'], tipo: 'PF', nome: 'Dono Fictício', taxaAdministracao: 1000, criadoEm: '' },
    { id: 'outra', papeis: ['proprietario'], tipo: 'PF', nome: 'Outra Dona', criadoEm: '' },
    { id: 'inq', papeis: ['inquilino'], tipo: 'PF', nome: 'Ana Inquilina', criadoEm: '' },
  );
  db.imoveis.push({ id: 'casa', apelido: 'Casa Azul', tipo: 'Casa', finalidade: 'residencial', endereco: { logradouro: 'Rua A', numero: '1' }, proprietarioId: 'dono', fotos: [], criadoEm: '' });
  db.contratos.push(contrato(extra));
  db.pagamentos.push(...pagamentos);
  return db;
}

describe('informe de rendimentos', () => {
  it('separa aluguel, condomínio e taxa, pelo mês em que foi pago', () => {
    // dez/2025 pago em janeiro (conta em 2026); jan/2026 em dia; fev/2026 com multa
    const db = base([pg('2025-12', '2026-01-05', 120000), pg('2026-01', '2026-01-10', 120000), pg('2026-02', '2026-02-20', 123000, { multa: 2000, juros: 1000 })]);
    const inf = informeDoProprietario(db, 'dono', 2026, HOJE);
    expect(inf.contratos).toHaveLength(1);
    const [jan, fev] = inf.contratos[0].meses;
    expect(jan).toEqual({ mes: '2026-01', aluguel: 200000, encargos: 40000, taxa: 20000 });
    expect(fev).toEqual({ mes: '2026-02', aluguel: 103000, encargos: 20000, taxa: 10300 });
    expect(inf.total).toEqual({ aluguel: 303000, encargos: 60000, taxa: 30300 });
    expect(liquido(inf.total)).toBe(332700);
    expect(pago(inf.total)).toBe(363000);
  });

  it('pagamento feito em dezembro do ano anterior fica fora; parcela paga em duas vezes divide certo entre os anos', () => {
    const db = base([pg('2025-12', '2025-12-10', 60000), pg('2025-12', '2026-01-08', 60000)]);
    const c = informeDoContrato(db, db.contratos[0], 2026, HOJE);
    expect(c.meses[0]).toEqual({ mes: '2026-01', aluguel: 50000, encargos: 10000, taxa: 5000 });
    const anterior = informeDoContrato(db, db.contratos[0], 2025, HOJE);
    expect(anterior.meses[11]).toEqual({ mes: '2025-12', aluguel: 50000, encargos: 10000, taxa: 5000 });
  });

  it('divisão com centavos quebrados soma exatamente a parcela', () => {
    const db = base([pg('2026-03', '2026-03-10', 33333), pg('2026-03', '2026-03-20', 33333), pg('2026-03', '2026-04-02', 53334)]);
    const c = informeDoContrato(db, db.contratos[0], 2026, HOJE);
    expect(pago(c.meses[2]) + pago(c.meses[3])).toBe(120000);
    expect(c.total).toEqual({ aluguel: 100000, encargos: 20000, taxa: 10000 });
  });

  it('inquilino vê o que pagou; outra proprietária não vê nada; ano sem pagamento fica vazio', () => {
    const db = base([pg('2026-05', '2026-05-10', 120000)]);
    const inq = informeDoInquilino(db, 'inq', 2026, HOJE);
    expect(pago(inq.total)).toBe(120000);
    expect(inq.contratos[0].proprietario?.nome).toBe('Dono Fictício');
    expect(informeDoProprietario(db, 'outra', 2026, HOJE).contratos).toEqual([]);
    expect(informeDoProprietario(db, 'dono', 2024, HOJE).contratos).toEqual([]);
    expect(proprietariosComRendimento(db, 2026, HOJE).map((x) => x.dono.nome)).toEqual(['Dono Fictício']);
  });

  it('pagamento em mês acertado antes do sistema também entra', () => {
    const db = base([pg('2026-02', '2026-02-10', 120000)], { emDiaAte: '2026-06' });
    expect(pago(informeDoProprietario(db, 'dono', 2026, HOJE).total)).toBe(120000);
  });

  it('até maio abre o ano anterior', () => {
    expect(anoDoInforme('2027-02-15')).toBe(2026);
    expect(anoDoInforme('2027-05-31')).toBe(2026);
    expect(anoDoInforme('2026-06-01')).toBe(2026);
  });
});
