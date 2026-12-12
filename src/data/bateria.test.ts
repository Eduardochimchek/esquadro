// Bateria de testes: regras de locação, ações (escritas) e importação com planilha problemática.
// Complementa dominio.test.ts. Datas fixas para não depender do dia em que roda.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bancoVazio, definirBancoParaTeste, getDb } from './store';
import {
  encerrarContrato,
  desfazerEncerramento,
  excluirContrato,
  excluirPessoa,
  lancarAvulso,
  registrarPagamento,
  registrarReajuste,
  registrarRepasses,
  renovarContrato,
  salvarContrato,
  salvarEmpresa,
  salvarPessoa,
  type ContratoEntrada,
} from './actions';
import {
  aluguelVigente,
  fimDoPrazo,
  multaProporcional,
  parcelaDoMes,
  parcelasDoContrato,
  primeiroVencimentoPadrao,
  repasseDaParcela,
  situacaoContrato,
  vencimentoDaParcela,
} from './selectors';
import type { Contrato, Database } from './types';
import { calcularDvCnpj } from '../lib/br';
import { criarXlsx, lerXlsx } from '../lib/xlsx';
import { converterDinheiro, converterPct, lerPlanilha, planejarImportacao } from '../planilha/importar';
import { MODELO } from '../planilha/modelo';

const HOJE = '2026-12-11';

function base(): Database {
  const db = bancoVazio();
  db.configurado = true;
  db.pessoas.push(
    { id: 'dono', papeis: ['proprietario'], tipo: 'PF', nome: 'Dono Fictício', taxaAdministracao: 1000, criadoEm: '' },
    { id: 'inq', papeis: ['inquilino'], tipo: 'PF', nome: 'Ana Inquilina', documento: '52998224725', criadoEm: '' },
    { id: 'outro', papeis: ['inquilino'], tipo: 'PF', nome: 'Bruno Outro', criadoEm: '' },
  );
  db.imoveis.push({ id: 'casa', apelido: 'Casa Azul', tipo: 'Casa', finalidade: 'residencial', endereco: { logradouro: 'Rua A', numero: '1' }, proprietarioId: 'dono', fotos: [], criadoEm: '' });
  return db;
}

function contrato(extra: Partial<Contrato> = {}): Contrato {
  const inicio = extra.inicio ?? '2026-01-10';
  const prazoMeses = extra.prazoMeses ?? 12;
  const dia = extra.diaVencimento ?? 10;
  return {
    id: 'c1',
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

const entrada = (extra: Partial<ContratoEntrada> = {}): ContratoEntrada => {
  const { id: _id, fim: _f, primeiroVencimento: _p, reajustes: _r, criadoEm: _c, ...resto } = contrato();
  return { ...resto, ...extra };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 11, 10, 0, 0));
  definirBancoParaTeste(base());
});

// ---------------- regras ----------------

describe('datas do contrato', () => {
  it('ano bissexto: vencimento dia 31 cai em 29/02/2028', () => {
    const c = contrato({ inicio: '2028-01-05', diaVencimento: 31 });
    expect(c.primeiroVencimento).toBe('2028-02-29');
    expect(vencimentoDaParcela(c, 2)).toBe('2028-03-31');
    expect(vencimentoDaParcela(c, 3)).toBe('2028-04-30');
  });
  it('30 meses a partir de 29/02 termina no dia anterior ao "aniversário"', () => {
    expect(fimDoPrazo('2028-02-29', 30)).toBe('2030-08-28');
    expect(fimDoPrazo('2026-03-01', 12)).toBe('2027-02-28');
  });
  it('primeiro vencimento combinado vale só para o 1º mês; depois volta ao dia do vencimento', () => {
    const c = contrato({ primeiroVencimento: '2026-01-20' });
    expect(parcelasDoContrato(getDb(), c, '2026-03-31', HOJE).map((p) => p.vencimento)).toEqual(['2026-01-20', '2026-02-10', '2026-03-10']);
  });
});

describe('situação do contrato', () => {
  it.each([
    [{ inicio: '2027-01-10' }, 'a-iniciar'],
    [{ inicio: '2026-03-01', prazoMeses: 12 }, 'vencendo'],
    [{ inicio: '2025-01-10', prazoMeses: 12 }, 'prazo-vencido'],
    [{ inicio: '2026-06-01', prazoMeses: 30 }, 'vigente'],
    [{ inicio: '2026-06-01', prazoMeses: 30, encerradoEm: '2027-01-15' }, 'encerrando'],
    [{ inicio: '2026-06-01', prazoMeses: 30, encerradoEm: '2026-11-30' }, 'encerrado'],
  ] as const)('%o fica %s', (extra, esperado) => {
    expect(situacaoContrato(contrato(extra), HOJE)).toBe(esperado);
  });
});

describe('multa por sair antes (proporcional)', () => {
  it('na metade do prazo paga metade da multa', () => {
    const c = contrato({ inicio: '2026-01-01', prazoMeses: 12 });
    const metade = multaProporcional(150000, 3, c.inicio, c.fim, '2026-07-02');
    expect(metade).toBeGreaterThan(220000);
    expect(metade).toBeLessThan(230000);
  });
  it('saída no fim do prazo ou depois não tem multa', () => {
    expect(multaProporcional(150000, 3, '2026-01-01', '2026-12-31', '2026-12-31')).toBe(0);
    expect(multaProporcional(150000, 3, '2026-01-01', '2026-12-31', '2027-02-01')).toBe(0);
  });
  it('no primeiro dia, a multa é cheia', () => {
    expect(multaProporcional(150000, 3, '2026-01-01', '2026-12-31', '2026-01-01')).toBe(450000);
  });
});

describe('parcelas e pagamentos', () => {
  it('aluguel pago adiantado (mês que ainda não venceu) fica pago', () => {
    const db = base();
    const c = contrato();
    db.contratos.push(c);
    db.pagamentos.push({ id: 'p', contratoId: 'c1', ref: '2026-12', data: '2026-12-01', valor: 150000, multa: 0, juros: 0, desconto: 0, forma: 'PIX', criadoEm: '' });
    expect(parcelaDoMes(db, c, '2026-12', HOJE)!.status).toBe('pago');
  });
  it('desconto combinado quita o mês mesmo pagando menos', () => {
    const db = base();
    const c = contrato();
    db.contratos.push(c);
    db.pagamentos.push({ id: 'p', contratoId: 'c1', ref: '2026-11', data: '2026-11-10', valor: 140000, multa: 0, juros: 0, desconto: 10000, forma: 'PIX', criadoEm: '' });
    const p = parcelaDoMes(db, c, '2026-11', HOJE)!;
    expect(p.saldo).toBe(0);
    expect(p.status).toBe('pago');
  });
  it('multa e juros entram no recebido mas não abatem o aluguel', () => {
    const db = base();
    const c = contrato();
    db.contratos.push(c);
    db.pagamentos.push({ id: 'p', contratoId: 'c1', ref: '2026-11', data: '2026-11-20', valor: 165500, multa: 15000, juros: 500, desconto: 0, forma: 'PIX', criadoEm: '' });
    const p = parcelaDoMes(db, c, '2026-11', HOJE)!;
    expect(p.recebido).toBe(165500);
    expect(p.principalPago).toBe(150000);
    expect(p.status).toBe('pago');
    // taxa de 10% sobre aluguel + multa + juros
    expect(repasseDaParcela(db, c, p).taxa).toBe(16550);
  });
  it('reajuste negativo (deflação) baixa o aluguel a partir do mês registrado', () => {
    const c = contrato({ reajustes: [{ id: 'r', aPartirDe: '2027-01', valorAnterior: 150000, valorNovo: 147000, indice: 'IGP-M', percentual: -200, registradoEm: '' }] });
    expect(aluguelVigente(c, '2026-12')).toBe(150000);
    expect(aluguelVigente(c, '2027-01')).toBe(147000);
  });
});

// ---------------- ações ----------------

describe('cadastro de pessoas', () => {
  it('recusa CPF com dígito errado e aceita o certo', () => {
    expect(() => salvarPessoa({ papeis: ['inquilino'], tipo: 'PF', nome: 'Teste', documento: '123.456.789-00' })).toThrow(/dígito/);
    expect(salvarPessoa({ papeis: ['inquilino'], tipo: 'PF', nome: 'Teste', documento: '123.456.789-09' }).documento).toBe('12345678909');
  });
  it('aceita CNPJ alfanumérico (formato novo)', () => {
    const base12 = 'AB12CD34EF56';
    const cnpj = base12 + calcularDvCnpj(base12);
    expect(salvarPessoa({ papeis: ['inquilino'], tipo: 'PJ', nome: 'Empresa Nova', documento: cnpj }).documento).toBe(cnpj);
  });
  it('não deixa cadastrar o mesmo CPF duas vezes', () => {
    expect(() => salvarPessoa({ papeis: ['fiador'], tipo: 'PF', nome: 'Ana de Novo', documento: '529.982.247-25' })).toThrow(/já está cadastrado/);
  });
  it('exige nome e papel', () => {
    expect(() => salvarPessoa({ papeis: ['inquilino'], tipo: 'PF', nome: '  ' })).toThrow(/nome/);
    expect(() => salvarPessoa({ papeis: [], tipo: 'PF', nome: 'Sem papel' })).toThrow(/proprietário, inquilino ou fiador/);
  });
  it('não exclui quem está em contrato nem dono de imóvel', () => {
    salvarContrato(entrada());
    expect(() => excluirPessoa('inq')).toThrow(/contrato/);
    expect(() => excluirPessoa('dono')).toThrow(/dono de imóvel/);
    excluirPessoa('outro');
    expect(getDb().pessoas.some((p) => p.id === 'outro')).toBe(false);
  });
});

describe('contratos', () => {
  it('um imóvel não aceita dois contratos ativos ao mesmo tempo', () => {
    salvarContrato(entrada());
    expect(() => salvarContrato(entrada({ inquilinoId: 'outro', inicio: '2026-06-01' }))).toThrow(/já tem contrato ativo/);
  });
  it('depois de encerrar, o imóvel aceita contrato novo a partir do dia seguinte', () => {
    const c = salvarContrato(entrada());
    encerrarContrato(c.id, '2026-08-31', 'Inquilino pediu para sair');
    const novo = salvarContrato(entrada({ inquilinoId: 'outro', inicio: '2026-09-01' }));
    expect(getDb().contratos).toHaveLength(2);
    // e aí não dá para desfazer o encerramento do primeiro
    expect(() => desfazerEncerramento(c.id)).toThrow(/já tem contrato ativo/);
    expect(novo.inquilinoId).toBe('outro');
  });
  it('garantia por fiador exige fiador; inquilino não pode ser fiador dele mesmo', () => {
    expect(() => salvarContrato(entrada({ garantia: 'fiador' }))).toThrow(/escolha o fiador/);
    expect(() => salvarContrato(entrada({ garantia: 'fiador', fiadorIds: ['inq'] }))).toThrow(/fiador dele mesmo/);
  });
  it('quem entra como fiador ganha o papel de fiador', () => {
    salvarContrato(entrada({ garantia: 'fiador', fiadorIds: ['outro'] }));
    expect(getDb().pessoas.find((p) => p.id === 'outro')!.papeis).toContain('fiador');
  });
  it('encerrar antes do início é recusado', () => {
    const c = salvarContrato(entrada());
    expect(() => encerrarContrato(c.id, '2025-12-31')).toThrow(/antes do início/);
  });
  it('renovar soma meses e recalcula o término', () => {
    const c = salvarContrato(entrada({ inicio: '2026-01-10', prazoMeses: 12 }));
    renovarContrato(c.id, 12);
    const r = getDb().contratos.find((x) => x.id === c.id)!;
    expect(r.prazoMeses).toBe(24);
    expect(r.fim).toBe('2028-01-09');
    expect(() => renovarContrato(c.id, 0)).toThrow();
  });
  it('contrato com pagamento não pode ser excluído (só encerrado)', () => {
    const c = salvarContrato(entrada());
    registrarPagamento({ contratoId: c.id, ref: '2026-02', data: '2026-02-10', valor: 150000, multa: 0, juros: 0, desconto: 0, forma: 'PIX' });
    expect(() => excluirContrato(c.id)).toThrow(/Encerre/);
  });
  it('reajuste registrado vale do mês indicado em diante', () => {
    const c = salvarContrato(entrada());
    registrarReajuste(c.id, { aPartirDe: '2027-02', valorAnterior: 150000, valorNovo: 156780, indice: 'IGP-M', percentual: 452 });
    const r = getDb().contratos.find((x) => x.id === c.id)!;
    expect(aluguelVigente(r, '2027-01')).toBe(150000);
    expect(aluguelVigente(r, '2027-02')).toBe(156780);
  });
});

describe('pagamentos, cobranças avulsas e repasses', () => {
  it('não aceita pagamento com data futura nem multa maior que o valor', () => {
    const c = salvarContrato(entrada());
    const p = { contratoId: c.id, ref: '2026-11', valor: 150000, multa: 0, juros: 0, desconto: 0, forma: 'PIX' };
    expect(() => registrarPagamento({ ...p, data: '2026-12-12' })).toThrow(/futuro/);
    expect(() => registrarPagamento({ ...p, data: '2026-11-10', valor: 100, multa: 200 })).toThrow(/passar do valor/);
    expect(() => registrarPagamento({ ...p, data: '2026-11-10', valor: 0 })).toThrow(/valor/);
  });
  it('cobrança avulsa soma no mês; desconto avulso subtrai', () => {
    const c = salvarContrato(entrada());
    lancarAvulso(c.id, '2026-11', 'Conserto do chuveiro', 12000);
    lancarAvulso(c.id, '2026-11', 'Desconto da pintura', -5000);
    const db = getDb();
    expect(parcelaDoMes(db, db.contratos[0], '2026-11', HOJE)!.devido).toBe(157000);
    expect(() => lancarAvulso(c.id, '2026-11', '', 100)).toThrow();
  });
  it('repasse feito zera o pendente do proprietário', () => {
    const c = salvarContrato(entrada());
    registrarPagamento({ contratoId: c.id, ref: '2026-11', data: '2026-11-10', valor: 150000, multa: 0, juros: 0, desconto: 0, forma: 'PIX' });
    let db = getDb();
    const p = parcelaDoMes(db, db.contratos[0], '2026-11', HOJE)!;
    const r = repasseDaParcela(db, db.contratos[0], p);
    expect(r.taxa).toBe(15000);
    expect(r.pendente).toBe(135000);
    registrarRepasses([{ contratoId: c.id, ref: '2026-11', valor: r.pendente }], HOJE);
    db = getDb();
    expect(repasseDaParcela(db, db.contratos[0], parcelaDoMes(db, db.contratos[0], '2026-11', HOJE)!).pendente).toBe(0);
    expect(() => registrarRepasses([], HOJE)).toThrow();
  });
});

// ---------------- planilha problemática ----------------

function planilha(dados: Partial<Record<string, Record<string, string | number | null>[]>>, embaralhar = false) {
  return criarXlsx(
    MODELO.abas.map((aba) => {
      const colunas = embaralhar ? [...aba.colunas].reverse() : aba.colunas;
      return {
        nome: aba.nome,
        colunas: colunas.map((c) => ({ titulo: c.titulo, formato: c.tipo === 'data' ? ('data' as const) : undefined })),
        linhas: [colunas.map((_, i) => (i === 0 ? 'Dica' : 'dica')), ...(dados[aba.chave] ?? []).map((l) => colunas.map((c) => l[c.chave] ?? null))],
      };
    }),
  );
}

describe('importação com problemas', () => {
  it('conversões de valor e percentual escritos de vários jeitos', () => {
    expect(converterDinheiro('R$ 1.850,50')).toBe(185050);
    expect(converterDinheiro('1850.5')).toBe(185050);
    expect(converterDinheiro(1850.5)).toBe(185050);
    expect(converterPct('10%')).toBe(1000);
    expect(converterPct(10)).toBe(1000);
    expect(converterPct('0,5%')).toBe(50);
  });

  it('linha com erro fica de fora, aviso entra, o resto importa', async () => {
    const arquivo = planilha({
      proprietarios: [
        { codigo: 'PRO-001', nome: 'Dona Certa', documento: '123.456.789-09' },
        { codigo: 'PRO-002', nome: '', documento: '111.444.777-35' },
      ],
      imoveis: [
        { codigo: 'IMO-001', proprietario: 'PRO-001', apelido: 'Apto 1', logradouro: 'Rua 1', numero: '1' },
        { codigo: 'IMO-002', proprietario: 'PRO-999', apelido: 'Apto 2', logradouro: 'Rua 2', numero: '2' },
      ],
      inquilinos: [
        { codigo: 'INQ-001', nome: 'Inquilino CPF Errado', documento: '111.111.111-12' },
        { codigo: 'INQ-002', nome: 'Inquilina Certa', documento: '987.654.321-00' },
      ],
      contratos: [
        { codigo: 'CON-001', imovel: 'IMO-001', inquilino: 'INQ-002', inicio: '10/01/2026', prazoMeses: 12, aluguelAtual: 1500, diaVencimento: 10 },
        { codigo: 'CON-002', imovel: 'IMO-001', inquilino: 'INQ-001', inicio: '01/06/2026', prazoMeses: 12, aluguelAtual: 1400, diaVencimento: 5 },
        { codigo: 'CON-003', imovel: 'IMO-001', inquilino: 'INQ-001', inicio: '31/02/2026', prazoMeses: 12, aluguelAtual: 1400, diaVencimento: 5 },
      ],
      pagamentos: [
        { contrato: 'CON-001', mes: '02/2026', data: '10/02/2026', valor: 1500 },
        { contrato: 'CON-404', mes: '02/2026', data: '10/02/2026', valor: 1500 },
      ],
    });
    const plano = planejarImportacao(bancoVazio(), lerPlanilha(await lerXlsx(arquivo)), HOJE);
    const onde = (aba: string) => plano.erros.filter((e) => e.aba === aba).map((e) => e.linha);
    expect(onde('Proprietários')).toEqual([4]); // sem nome (linha 1 = títulos, 2 = dica)
    expect(onde('Imóveis')).toEqual([4]); // proprietário inexistente
    expect(onde('Contratos')).toEqual([4, 5]); // sobrepõe o CON-001; data que não existe
    expect(onde('Pagamentos')).toEqual([4]); // contrato inexistente
    expect(plano.avisos.some((a) => a.aba === 'Inquilinos' && /CPF/.test(a.texto))).toBe(true);
    expect(plano.db.pessoas.map((p) => p.codigo).sort()).toEqual(['INQ-001', 'INQ-002', 'PRO-001']);
    expect(plano.db.imoveis).toHaveLength(1);
    expect(plano.db.contratos).toHaveLength(1);
    expect(plano.db.pagamentos).toHaveLength(1);
  });

  it('colunas fora de ordem ainda casam pelo título', async () => {
    const arquivo = planilha(
      {
        proprietarios: [{ codigo: 'PRO-001', nome: 'Dona Certa', documento: '12345678909', telefone: '51999990000' }],
        imoveis: [{ codigo: 'IMO-001', proprietario: 'PRO-001', apelido: 'Apto 1', logradouro: 'Rua 1', numero: '1' }],
      },
      true,
    );
    const plano = planejarImportacao(bancoVazio(), lerPlanilha(await lerXlsx(arquivo)), HOJE);
    expect(plano.erros).toEqual([]);
    expect(plano.db.pessoas[0]).toMatchObject({ nome: 'Dona Certa', documento: '12345678909', telefone: '(51) 99999-0000' });
    expect(plano.db.imoveis[0].proprietarioId).toBe(plano.db.pessoas[0].id);
  });

  it('referência pelo CPF ou pelo nome no lugar do código', async () => {
    const arquivo = planilha({
      proprietarios: [{ codigo: 'PRO-001', nome: 'Dona Certa', documento: '123.456.789-09' }],
      imoveis: [
        { codigo: 'IMO-001', proprietario: '123.456.789-09', apelido: 'Pelo CPF', logradouro: 'Rua 1', numero: '1' },
        { codigo: 'IMO-002', proprietario: 'Dona Certa', apelido: 'Pelo nome', logradouro: 'Rua 2', numero: '2' },
      ],
    });
    const plano = planejarImportacao(bancoVazio(), lerPlanilha(await lerXlsx(arquivo)), HOJE);
    expect(plano.erros).toEqual([]);
    expect(plano.db.imoveis.every((i) => i.proprietarioId === plano.db.pessoas[0].id)).toBe(true);
  });

  it('planilha sem as abas do modelo avisa o que faltou', async () => {
    const vazia = criarXlsx([{ nome: 'Planilha1', colunas: [{ titulo: 'A' }], linhas: [['x']] }]);
    const leitura = lerPlanilha(await lerXlsx(vazia));
    expect(leitura.faltando.length).toBe(MODELO.abas.length);
    expect(planejarImportacao(bancoVazio(), leitura, HOJE).total).toBe(0);
  });
});

describe('planilha depois de cadastrar pela tela (códigos iguais, cadastros diferentes)', () => {
  /** O que a tela grava: os formulários já numeram PRO-001, IMO-001, INQ-001, CON-001. */
  function cadastradoPelaTela(): Database {
    const db = base();
    db.pessoas = db.pessoas.map((p) => ({ ...p, codigo: p.id === 'dono' ? 'PRO-001' : p.id === 'inq' ? 'INQ-001' : 'INQ-002' }));
    db.imoveis = db.imoveis.map((i) => ({ ...i, codigo: 'IMO-001' }));
    db.contratos.push(contrato({ codigo: 'CON-001' }), contrato({ id: 'c2', codigo: 'CON-002', inquilinoId: 'outro', inicio: '2020-01-10', encerradoEm: '2021-01-09' }));
    return db;
  }

  it('não sobrescreve: entra como cadastro novo, com o próximo código, e avisa', async () => {
    const atual = cadastradoPelaTela();
    const arquivo = planilha({
      proprietarios: [{ codigo: 'PRO-001', nome: 'Dona da Planilha', documento: '111.444.777-35' }],
      imoveis: [{ codigo: 'IMO-001', proprietario: 'PRO-001', apelido: 'Sala da Planilha', logradouro: 'Rua B', numero: '2' }],
      inquilinos: [{ codigo: 'INQ-001', nome: 'Inquilino da Planilha', documento: '987.654.321-00' }],
      contratos: [{ codigo: 'CON-001', imovel: 'IMO-001', inquilino: 'INQ-001', inicio: '01/08/2026', prazoMeses: 30, aluguelAtual: 2000, diaVencimento: 5 }],
      pagamentos: [{ contrato: 'CON-001', mes: '09/2026', data: '05/09/2026', valor: 2000 }],
    });
    const plano = planejarImportacao(atual, lerPlanilha(await lerXlsx(arquivo)), HOJE);
    expect(plano.erros).toEqual([]);
    // o que já existia ficou igual
    for (const k of ['pessoas', 'imoveis', 'contratos'] as const) {
      for (const antigo of atual[k]) expect(plano.db[k].find((x) => x.id === antigo.id)).toEqual(antigo);
    }
    const dona = plano.db.pessoas.find((p) => p.nome === 'Dona da Planilha')!;
    const sala = plano.db.imoveis.find((i) => i.apelido === 'Sala da Planilha')!;
    const inq = plano.db.pessoas.find((p) => p.nome === 'Inquilino da Planilha')!;
    expect([dona.codigo, sala.codigo, inq.codigo]).toEqual(['PRO-002', 'IMO-002', 'INQ-003']);
    expect(sala.proprietarioId).toBe(dona.id);
    const novo = plano.db.contratos.find((c) => c.imovelId === sala.id)!;
    expect(novo).toMatchObject({ codigo: 'CON-003', inquilinoId: inq.id });
    expect(plano.db.pagamentos.map((p) => p.contratoId)).toEqual([novo.id]);
    expect(plano.avisos.filter((a) => /já é de/.test(a.texto))).toHaveLength(4);
  });

  it('mesmo código e mesma pessoa/imóvel/contrato: atualiza (ida e volta da planilha)', async () => {
    const atual = cadastradoPelaTela();
    const arquivo = planilha({
      proprietarios: [{ codigo: 'PRO-001', nome: 'Dono Fictício', telefone: '51 3333 0000' }],
      imoveis: [{ codigo: 'IMO-001', proprietario: 'PRO-001', apelido: 'Casa Azul reformada', logradouro: 'Rua A', numero: '1' }],
      contratos: [{ codigo: 'CON-001', imovel: 'IMO-001', inquilino: 'INQ-001', inicio: '10/01/2026', prazoMeses: 12, aluguelAtual: 1500, diaVencimento: 10 }],
    });
    const plano = planejarImportacao(atual, lerPlanilha(await lerXlsx(arquivo)), HOJE);
    expect(plano.erros).toEqual([]);
    expect(plano.avisos).toEqual([]);
    expect(plano.db.pessoas).toHaveLength(3);
    expect(plano.db.pessoas.find((p) => p.id === 'dono')!.telefone).toBe('(51) 3333-0000');
    expect(plano.db.imoveis).toHaveLength(1);
    expect(plano.db.imoveis[0].apelido).toBe('Casa Azul reformada');
    expect(plano.db.contratos).toHaveLength(2);
  });

  it('pagamento de contrato que ficou de fora não cai no contrato antigo de mesmo código', async () => {
    const atual = cadastradoPelaTela();
    const arquivo = planilha({
      inquilinos: [{ codigo: 'INQ-009', nome: 'Novo Inquilino' }],
      contratos: [{ codigo: 'CON-002', imovel: 'IMO-001', inquilino: 'INQ-009', inicio: '31/02/2026', prazoMeses: 12, aluguelAtual: 1000, diaVencimento: 5 }],
      pagamentos: [{ contrato: 'CON-002', mes: '03/2026', data: '05/03/2026', valor: 1000 }],
    });
    const plano = planejarImportacao(atual, lerPlanilha(await lerXlsx(arquivo)), HOJE);
    expect(plano.db.pagamentos).toHaveLength(0);
    expect(plano.erros.find((e) => e.aba === 'Pagamentos')?.texto).toMatch(/CON-002 ficou de fora/);
  });
});

describe('aluguéis acertados antes do sistema (emDiaAte)', () => {
  it('contrato antigo sem histórico: só conta atraso depois do mês acertado', () => {
    const semMarca = contrato({ inicio: '2025-01-10', prazoMeses: 30 });
    const db = { ...base(), contratos: [semMarca] };
    expect(parcelasDoContrato(db, semMarca, HOJE, HOJE).filter((p) => p.status === 'atrasado')).toHaveLength(23);
    const marcado = { ...semMarca, emDiaAte: '2026-10' };
    const db2 = { ...base(), contratos: [marcado] };
    const abertas = parcelasDoContrato(db2, marcado, HOJE, HOJE);
    expect(abertas.map((p) => p.ref)).toEqual(['2026-11', '2026-12']);
    expect(parcelaDoMes(db2, marcado, '2026-09', HOJE)).toBeUndefined();
    expect(parcelaDoMes(db2, marcado, '2026-11', HOJE)?.status).toBe('atrasado');
  });

  it('pagamento lançado num mês acertado continua aparecendo', () => {
    const c = { ...contrato({ inicio: '2025-01-10' }), emDiaAte: '2026-10' };
    const db = { ...base(), contratos: [c], pagamentos: [{ id: 'pg', contratoId: c.id, ref: '2026-03', data: '2026-03-10', valor: 150000, multa: 0, juros: 0, desconto: 0, forma: 'PIX', criadoEm: '' }] };
    expect(parcelasDoContrato(db, c, HOJE, HOJE).map((p) => p.ref)).toEqual(['2026-03', '2026-11', '2026-12']);
  });

  it('não aceita mês acertado no futuro', () => {
    expect(() => salvarContrato(entrada({ emDiaAte: '2027-05' }))).toThrow(/mês atual/);
  });

  it('planilha: sem a coluna, conta a partir do 1º pagamento informado; sem pagamento, até o mês passado (com aviso)', async () => {
    const arquivo = planilha({
      imoveis: [
        { codigo: 'IMO-001', proprietario: 'Dono Fictício', apelido: 'A', logradouro: 'Rua A', numero: '1' },
        { codigo: 'IMO-002', proprietario: 'Dono Fictício', apelido: 'B', logradouro: 'Rua B', numero: '2' },
        { codigo: 'IMO-003', proprietario: 'Dono Fictício', apelido: 'C', logradouro: 'Rua C', numero: '3' },
        { codigo: 'IMO-004', proprietario: 'Dono Fictício', apelido: 'D', logradouro: 'Rua D', numero: '4' },
      ],
      contratos: [
        { codigo: 'CON-001', imovel: 'IMO-001', inquilino: 'Ana Inquilina', inicio: '10/01/2024', prazoMeses: 36, aluguelAtual: 1000, diaVencimento: 10 },
        { codigo: 'CON-002', imovel: 'IMO-002', inquilino: 'Ana Inquilina', inicio: '10/01/2024', prazoMeses: 36, aluguelAtual: 1000, diaVencimento: 10 },
        { codigo: 'CON-003', imovel: 'IMO-003', inquilino: 'Ana Inquilina', inicio: '10/01/2024', prazoMeses: 36, aluguelAtual: 1000, diaVencimento: 10, emDiaAte: '06/2026' },
        { codigo: 'CON-004', imovel: 'IMO-004', inquilino: 'Ana Inquilina', inicio: '10/01/2024', prazoMeses: 36, aluguelAtual: 1000, diaVencimento: 10, emDiaAte: 'Nenhum' },
      ],
      pagamentos: [{ contrato: 'CON-001', mes: '09/2026', data: '10/09/2026', valor: 1000 }],
    });
    const plano = planejarImportacao(base(), lerPlanilha(await lerXlsx(arquivo)), HOJE);
    expect(plano.erros).toEqual([]);
    const em = (cod: string) => plano.db.contratos.find((c) => c.codigo === cod)!.emDiaAte;
    expect([em('CON-001'), em('CON-002'), em('CON-003'), em('CON-004')]).toEqual(['2026-08', '2026-11', '2026-06', undefined]);
    expect(plano.avisos.find((a) => /CON-002/.test(a.texto))?.texto).toMatch(/considerei pagos os aluguéis até novembro de 2026/);
  });
});

describe('pagamentos antigos já repassados ao dono', () => {
  const pagos = async (repassado: Record<string, string | undefined>) => {
    const arquivo = planilha({
      contratos: [{ codigo: 'CON-001', imovel: 'Casa Azul', inquilino: 'Ana Inquilina', inicio: '10/01/2026', prazoMeses: 30, aluguelAtual: 1500, diaVencimento: 10 }],
      pagamentos: ['10', '11', '12'].map((m) => ({ contrato: 'CON-001', mes: `${m}/2026`, data: `10/${m}/2026`, valor: 1500, repassado: repassado[m] ?? null })),
    });
    const plano = planejarImportacao(base(), lerPlanilha(await lerXlsx(arquivo)), HOJE);
    expect(plano.erros).toEqual([]);
    const c = plano.db.contratos[0];
    const pendente = (ref: string) => repasseDaParcela(plano.db, c, parcelaDoMes(plano.db, c, ref, HOJE)!).pendente;
    return { plano, pendente };
  };

  it('coluna vazia: meses passados entram como repassados (com aviso); o mês atual fica para repassar', async () => {
    const { plano, pendente } = await pagos({});
    expect([pendente('2026-10'), pendente('2026-11'), pendente('2026-12')]).toEqual([0, 0, 135000]);
    expect(plano.db.repasses).toHaveLength(2);
    expect(plano.db.repasses[0]).toMatchObject({ valor: 135000, obs: 'Repassado antes do sistema (planilha)' });
    expect(plano.avisos.find((a) => /já repassados/.test(a.texto))?.texto).toMatch(/^2 pagamentos de meses passados/);
  });

  it('Sim e Não escritos valem mais que a regra do mês (e aceita S e N)', async () => {
    const { plano, pendente } = await pagos({ '10': 'Não', '11': 'n', '12': 'S' });
    expect([pendente('2026-10'), pendente('2026-11'), pendente('2026-12')]).toEqual([135000, 135000, 0]);
    expect(plano.avisos.some((a) => /já repassados/.test(a.texto))).toBe(false);
  });

  it('subir a mesma planilha de novo não repassa duas vezes', async () => {
    const { plano } = await pagos({});
    const arquivo = planilha({
      contratos: [{ codigo: 'CON-001', imovel: 'Casa Azul', inquilino: 'Ana Inquilina', inicio: '10/01/2026', prazoMeses: 30, aluguelAtual: 1500, diaVencimento: 10 }],
      pagamentos: ['10', '11', '12'].map((m) => ({ contrato: 'CON-001', mes: `${m}/2026`, data: `10/${m}/2026`, valor: 1500 })),
    });
    const segunda = planejarImportacao(plano.db, lerPlanilha(await lerXlsx(arquivo)), HOJE);
    expect(segunda.db.repasses).toHaveLength(2);
  });
});

describe('dados do escritório', () => {
  it('CNPJ digitado com máscara é guardado normalizado; dígito errado é recusado', () => {
    salvarEmpresa({ documento: '11.222.333/0001-81' });
    expect(getDb().empresa.documento).toBe('11222333000181');
    expect(() => salvarEmpresa({ documento: '11.222.333/0001-82' })).toThrow(/dígito/);
    salvarEmpresa({ documento: '' });
    expect(getDb().empresa.documento).toBeUndefined();
  });

  it('chave PIX que não é de nenhum tipo é recusada; a digitada com máscara fica como está', () => {
    expect(() => salvarEmpresa({ pixChave: 'Banrisul ag 0815' })).toThrow(/PIX não reconhecida/);
    salvarEmpresa({ pixChave: '(51) 99812-4410' });
    expect(getDb().empresa.pixChave).toBe('(51) 99812-4410');
    salvarEmpresa({ pixChave: '' });
  });
});
