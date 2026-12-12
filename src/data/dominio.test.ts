import { describe, expect, it } from 'vitest';
import { bancoVazio } from './store';
import { validarContrato } from './actions';
import { parcelasEmAtraso } from './selectors';
import {
  alertas,
  aluguelVigente,
  encargosDeAtraso,
  fimDoPrazo,
  parcelaDoMes,
  parcelasDoContrato,
  primeiroVencimentoPadrao,
  reajusteDaVez,
  repasseDaParcela,
  resumoDoMes,
  situacaoContrato,
} from './selectors';
import type { Contrato, Database } from './types';
import { criarXlsx, lerXlsx } from '../lib/xlsx';
import { lerPlanilha, planejarImportacao, converterData, converterMes, converterDocumento } from '../planilha/importar';
import { abasParaExportar, comCodigos } from '../planilha/exportar';
import { MODELO } from '../planilha/modelo';

function base(): Database {
  const db = bancoVazio();
  db.pessoas.push(
    { id: 'dono', papeis: ['proprietario'], tipo: 'PF', nome: 'Maurício Dono', taxaAdministracao: 1000, criadoEm: '' },
    { id: 'inq', papeis: ['inquilino'], tipo: 'PF', nome: 'Ana Inquilina', criadoEm: '' },
  );
  db.imoveis.push({ id: 'casa', apelido: 'Casa Azul', tipo: 'Casa', finalidade: 'residencial', endereco: { logradouro: 'Rua A', numero: '1' }, proprietarioId: 'dono', fotos: [], criadoEm: '' });
  return db;
}

function contrato(extra: Partial<Contrato> = {}): Contrato {
  const inicio = extra.inicio ?? '2026-01-10';
  const prazoMeses = extra.prazoMeses ?? 12;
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
    diaVencimento: 10,
    primeiroVencimento: primeiroVencimentoPadrao(inicio, 10),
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

describe('contrato e parcelas', () => {
  it('12 meses a partir de 10/01 termina em 09/01 do ano seguinte; 1º vencimento no mês seguinte', () => {
    const c = contrato();
    expect(c.fim).toBe('2027-01-09');
    expect(c.primeiroVencimento).toBe('2026-02-10');
  });

  it('status: pago, atrasado com dias, hoje e a vencer', () => {
    const db = base();
    db.contratos.push(contrato());
    db.pagamentos.push({ id: 'p1', contratoId: 'c1', ref: '2026-02', data: '2026-02-09', valor: 150000, multa: 0, juros: 0, desconto: 0, forma: 'PIX', criadoEm: '' });
    const hoje = '2026-04-10';
    const ps = parcelasDoContrato(db, db.contratos[0], hoje, hoje);
    expect(ps.map((p) => [p.ref, p.status])).toEqual([
      ['2026-02', 'pago'],
      ['2026-03', 'atrasado'],
      ['2026-04', 'hoje'],
    ]);
    expect(ps[1].diasAtraso).toBe(31);
  });

  it('dia 31 vira o último dia do mês curto', () => {
    const db = base();
    db.contratos.push(contrato({ diaVencimento: 31, primeiroVencimento: '2026-01-31' }));
    expect(parcelaDoMes(db, db.contratos[0], '2026-02', '2026-01-01')?.vencimento).toBe('2026-02-28');
  });

  it('multa de 10% uma vez e juros de 1% ao mês pro rata', () => {
    const c = contrato();
    const r = encargosDeAtraso(c, { saldo: 150000, vencimento: '2026-03-10' }, '2026-03-25');
    expect(r).toEqual({ dias: 15, multa: 15000, juros: 750 });
  });

  it('pagamento parcial deixa saldo e mantém atraso', () => {
    const db = base();
    db.contratos.push(contrato());
    db.pagamentos.push({ id: 'p1', contratoId: 'c1', ref: '2026-02', data: '2026-02-09', valor: 100000, multa: 0, juros: 0, desconto: 0, forma: 'PIX', criadoEm: '' });
    const p = parcelaDoMes(db, db.contratos[0], '2026-02', '2026-03-01')!;
    expect(p.saldo).toBe(50000);
    expect(p.status).toBe('atrasado');
  });

  it('contrato encerrado para de cobrar depois do mês de saída', () => {
    const db = base();
    db.contratos.push(contrato({ encerradoEm: '2026-05-20' }));
    const ps = parcelasDoContrato(db, db.contratos[0], '2026-12-31', '2026-12-31');
    expect(ps.at(-1)?.ref).toBe('2026-05');
    expect(situacaoContrato(db.contratos[0], '2026-12-31')).toBe('encerrado');
  });

  it('segue cobrando depois do prazo (prazo indeterminado) e marca a parcela', () => {
    const db = base();
    db.contratos.push(contrato());
    const ps = parcelasDoContrato(db, db.contratos[0], '2027-03-31', '2027-03-31');
    expect(ps).toHaveLength(14);
    expect(ps[12].aposPrazo).toBe(true);
    expect(situacaoContrato(db.contratos[0], '2027-03-31')).toBe('prazo-vencido');
  });
});

describe('reajuste', () => {
  it('pede reajuste no aniversário e aplica do 13º vencimento em diante', () => {
    const c = contrato({ prazoMeses: 30, fim: fimDoPrazo('2026-01-10', 30) });
    const r = reajusteDaVez(c, '2026-12-20')!;
    expect(r.aniversario).toBe('2027-01-10');
    expect(r.aPartirDe).toBe('2027-02');
    expect(r.feito).toBe(false);
    const comReajuste = { ...c, reajustes: [{ id: 'r', aPartirDe: '2027-02', valorAnterior: 150000, valorNovo: 156000, indice: 'IGP-M', percentual: 400, registradoEm: '' }] };
    expect(reajusteDaVez(comReajuste, '2026-12-20')!.feito).toBe(true);
    expect(aluguelVigente(comReajuste, '2027-01')).toBe(150000);
    expect(aluguelVigente(comReajuste, '2027-02')).toBe(156000);
  });

  it('reajuste feito antes de entrar no sistema não gera alerta', () => {
    const c = contrato({ inicio: '2024-01-10', prazoMeses: 36, fim: fimDoPrazo('2024-01-10', 36), primeiroVencimento: '2024-02-10', reajusteBase: '2026-01' });
    expect(reajusteDaVez(c, '2026-03-01')!.feito).toBe(true);
  });
});

describe('repasse', () => {
  it('taxa sobre aluguel; condomínio passa direto', () => {
    const db = base();
    db.contratos.push(contrato({ encargos: [{ id: 'e', descricao: 'Condomínio', valor: 40000 }] }));
    db.pagamentos.push({ id: 'p1', contratoId: 'c1', ref: '2026-02', data: '2026-02-10', valor: 190000, multa: 0, juros: 0, desconto: 0, forma: 'PIX', criadoEm: '' });
    const c = db.contratos[0];
    const p = parcelaDoMes(db, c, '2026-02', '2026-02-11')!;
    const r = repasseDaParcela(db, c, p);
    expect(r.taxa).toBe(15000);
    expect(r.aRepassar).toBe(175000);
    expect(r.pendente).toBe(175000);
  });
});

describe('alertas e painel', () => {
  it('atraso é crítico; contrato terminando e falta digitalizar aparecem', () => {
    const db = base();
    db.contratos.push(contrato());
    const lista = alertas(db, '2026-12-15');
    expect(lista[0].tipo).toBe('atraso');
    expect(lista.some((a) => a.tipo === 'contrato-fim')).toBe(true);
    expect(lista.some((a) => a.tipo === 'digitalizar')).toBe(true);
    expect(lista.some((a) => a.tipo === 'reajuste')).toBe(true);
  });

  it('resumo do mês', () => {
    const db = base();
    db.contratos.push(contrato());
    db.pagamentos.push({ id: 'p1', contratoId: 'c1', ref: '2026-02', data: '2026-02-10', valor: 150000, multa: 0, juros: 0, desconto: 0, forma: 'PIX', criadoEm: '' });
    const r = resumoDoMes(db, '2026-03', '2026-03-15');
    expect(r.previsto).toBe(150000);
    expect(r.atrasoValor).toBe(150000);
    expect(r.atrasoInquilinos).toBe(1);
    expect(r.aRepassar).toBe(135000);
  });
});

describe('conversões da planilha', () => {
  it('datas e meses em vários jeitos', () => {
    expect(converterData('05/01/2026')).toBe('2026-01-05');
    expect(converterData('5/1/26')).toBe('2026-01-05');
    expect(converterData(46027)).toBe('2026-01-05');
    expect(() => converterData('31/02/2026')).toThrow(/não existe/);
    expect(converterMes('04/2026')).toBe('2026-04');
    expect(converterMes('2026-04-01')).toBe('2026-04');
    expect(converterMes('abr/2026')).toBe('2026-04');
    expect(converterMes('Março de 2026')).toBe('2026-03');
  });
  it('CPF que o Excel guardou como número volta com zero', () => {
    expect(converterDocumento(12345678909)).toBe('12345678909');
    expect(converterDocumento(1234567890)).toBe('01234567890');
  });
});

/** Monta uma planilha no formato do modelo a partir de objetos por título de coluna. */
function planilha(dados: Partial<Record<string, Record<string, string | number>[]>>) {
  return criarXlsx(
    MODELO.abas.map((aba) => ({
      nome: aba.nome,
      colunas: aba.colunas.map((c) => ({ titulo: c.titulo, formato: c.tipo === 'data' ? ('data' as const) : c.tipo === 'pct' ? ('pct' as const) : undefined })),
      linhas: [
        aba.colunas.map((_, i) => (i === 0 ? 'Dica' : 'dica qualquer')),
        ...(dados[aba.chave] ?? []).map((l) => aba.colunas.map((c) => l[c.chave] ?? null)),
        aba.colunas.map((c) => (c.tipo === 'codigo' ? `${aba.prefixo}-099` : null)),
      ],
    })),
  );
}

describe('importação da planilha', () => {
  const arquivo = () =>
    planilha({
      proprietarios: [{ codigo: 'PRO-001', nome: 'Maurício Proprietário', documento: '123.456.789-09', taxaAdministracao: 8 }],
      imoveis: [{ codigo: 'IMO-001', proprietario: 'PRO-001', apelido: 'Casa da Praça', logradouro: 'Rua da Praça', numero: '10', cidade: 'Canoas', uf: 'RS' }],
      inquilinos: [{ codigo: 'INQ-001', nome: 'Beatriz Locatária', documento: '987.654.321-00', whatsapp: '51999990000' }],
      fiadores: [{ codigo: 'FIA-001', nome: 'Carlos Fiador', documento: '111.444.777-35' }],
      contratos: [
        {
          codigo: 'CON-001',
          imovel: 'IMO-001',
          inquilino: 'INQ-001',
          fiador: 'FIA-001',
          inicio: '2025-03-10',
          prazoMeses: 30,
          aluguelAtual: 1950,
          aluguelInicial: 1800,
          ultimoReajuste: '04/2026',
          diaVencimento: 10,
          multaAtraso: 10,
          garantia: 'Fiador',
          condominio: 350,
        },
        { codigo: 'CON-002', imovel: 'IMO-404', inquilino: 'INQ-001', inicio: '2026-01-01', prazoMeses: 12, aluguelAtual: 900, diaVencimento: 5 },
      ],
      pagamentos: [{ contrato: 'CON-001', mes: '04/2026', data: '2026-04-09', valor: 2300 }],
    });

  it('cria tudo ligado pelos códigos e aponta a linha com erro', async () => {
    const leitura = lerPlanilha(await lerXlsx(arquivo()));
    const plano = planejarImportacao(bancoVazio(), leitura, '2026-12-11');
    expect(plano.erros).toEqual([{ aba: 'Contratos', linha: 4, texto: 'imóvel "IMO-404" não está na aba Imóveis' }]);
    const { db } = plano;
    expect(db.pessoas).toHaveLength(3);
    expect(db.pessoas.find((p) => p.codigo === 'PRO-001')!.taxaAdministracao).toBe(800);
    const c = db.contratos[0];
    expect(c.aluguel).toBe(180000);
    expect(c.reajustes).toHaveLength(1);
    expect(aluguelVigente(c, '2026-05')).toBe(195000);
    expect(c.fim).toBe('2027-09-09');
    expect(c.garantia).toBe('fiador');
    expect(c.fiadorIds).toHaveLength(1);
    expect(c.encargos[0]).toMatchObject({ descricao: 'Condomínio', valor: 35000 });
    expect(c.multaAtraso).toBe(1000);
    expect(db.pagamentos).toHaveLength(1);
    expect(db.pessoas.find((p) => p.codigo === 'INQ-001')!.whatsapp).toBe('(51) 99999-0000');
  });

  it('reimportar não duplica; exportar e importar de volta não muda nada', async () => {
    const primeira = planejarImportacao(bancoVazio(), lerPlanilha(await lerXlsx(arquivo())), '2026-12-11').db;
    const segunda = planejarImportacao(primeira, lerPlanilha(await lerXlsx(arquivo())), '2026-12-11');
    expect(segunda.resumo.reduce((s, r) => s + r.novos, 0)).toBe(0);
    expect(segunda.db.pessoas).toHaveLength(3);
    expect(segunda.db.pagamentos).toHaveLength(1);

    const exportado = criarXlsx(abasParaExportar(comCodigos(primeira), '2026-12-11'));
    const terceira = planejarImportacao(primeira, lerPlanilha(await lerXlsx(exportado)), '2026-12-11');
    expect(terceira.erros).toEqual([]);
    expect(terceira.resumo.reduce((s, r) => s + r.novos, 0)).toBe(0);
    expect(terceira.db.contratos[0].reajustes).toHaveLength(1);
    expect(aluguelVigente(terceira.db.contratos[0], '2026-05')).toBe(195000);
  });
});

describe('dados de exemplo', () => {
  it('são iguais a cada vez e mostram as situações do dia a dia', async () => {
    const { bancoDeExemplo } = await import('./exemplo');
    const dia = '2026-12-11';
    const a = bancoDeExemplo(dia);
    const b = bancoDeExemplo(dia);
    expect(JSON.stringify({ ...a, atividades: [] }).replace(/"(criadoEm|registradoEm|quando)":"[^"]+"/g, '')).toBe(
      JSON.stringify({ ...b, atividades: [] }).replace(/"(criadoEm|registradoEm|quando)":"[^"]+"/g, ''),
    );
    const tipos = new Set(alertas(a, dia).map((x) => x.tipo));
    for (const t of ['atraso', 'contrato-fim', 'reajuste', 'prazo-vencido', 'garantia'] as const) expect(tipos, t).toContain(t);
    // nenhum contrato se sobrepõe no mesmo imóvel
    for (const c of a.contratos) expect(() => validarContrato(a, c)).not.toThrow();
  });

  it('funcionam em qualquer dia do mês', async () => {
    const { bancoDeExemplo } = await import('./exemplo');
    for (const dia of ['2027-01-01', '2027-02-28', '2027-03-31', '2026-07-15']) {
      const db = bancoDeExemplo(dia);
      expect(db.pagamentos.every((p) => p.data <= dia)).toBe(true);
      expect(alertas(db, dia).some((x) => x.tipo === 'atraso')).toBe(true);
    }
  });
});

describe('planilha com os dados de exemplo', () => {
  it('ida e volta traz tudo de volta', async () => {
    const { bancoDeExemplo } = await import('./exemplo');
    const dia = '2026-12-11';
    const db = comCodigos(bancoDeExemplo(dia));
    const abas = await lerXlsx(criarXlsx(abasParaExportar(db, dia)));
    const plano = planejarImportacao(bancoVazio(), lerPlanilha(abas), dia);
    expect(plano.erros).toEqual([]);
    for (const k of ['pessoas', 'imoveis', 'contratos', 'pagamentos'] as const) expect(plano.db[k].length, k).toBe(db[k].length);
    // e o sentido não muda: os mesmos aluguéis em atraso, com os mesmos valores
    const atrasos = (d: Database) => parcelasEmAtraso(d, dia).map((l) => `${l.contrato.codigo} ${l.parcela.ref} ${l.parcela.saldo}`).sort();
    expect(atrasos(plano.db)).toEqual(atrasos(db));
    // e o que falta repassar a cada dono é o mesmo
    const aRepassar = (d: Database) =>
      d.contratos
        .flatMap((c) => parcelasDoContrato(d, c, dia, dia).filter((p) => p.recebido > 0).map((p) => `${c.codigo} ${p.ref} ${repasseDaParcela(d, c, p).pendente}`))
        .filter((x) => !x.endsWith(' 0'))
        .sort();
    expect(aRepassar(plano.db)).toEqual(aRepassar(db));
  });
});
