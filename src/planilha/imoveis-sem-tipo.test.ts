// Planilha preenchida por gente: coluna Tipo em branco, várias unidades no mesmo número da rua e
// linhas de pagamento deixadas prontas para o mês que vem. Nomes e documentos inventados.
import { describe, expect, it } from 'vitest';
import { numeroDaEtiqueta } from '../components/QuadroChaves';
import { bancoVazio } from '../data/store';
import type { Database, Imovel } from '../data/types';
import { nomeAlemDaUnidade, tipoPeloNome, unidadePeloNome } from '../lib/imovel';
import { criarXlsx, lerXlsx } from '../lib/xlsx';
import { lerPlanilha, planejarImportacao } from './importar';
import { MODELO } from './modelo';

const HOJE = '2026-12-15';

type Linhas = Partial<Record<string, Record<string, string | number | null>[]>>;
const planilha = (dados: Linhas) =>
  criarXlsx(
    MODELO.abas.map((aba) => ({
      nome: aba.nome,
      colunas: aba.colunas.map((c) => ({ titulo: c.titulo })),
      linhas: [aba.colunas.map((_, i) => (i === 0 ? 'Dica' : 'dica')), ...(dados[aba.chave] ?? []).map((l) => aba.colunas.map((c) => l[c.chave] ?? null))],
    })),
  );
const importar = async (atual: Database, dados: Linhas) => planejarImportacao(atual, lerPlanilha(await lerXlsx(planilha(dados))), HOJE);

const imovel = (codigo: string, apelido: string, extra: Record<string, string> = {}) => ({ codigo, apelido, proprietario: 'PRO-001', logradouro: 'Rua das Flores', numero: '50', ...extra });
const DADOS: Linhas = {
  proprietarios: [{ codigo: 'PRO-001', nome: 'Dono Ficticio' }],
  imoveis: [imovel('KIT-001', 'KITINETE - 001 '), imovel('KIT-002', 'KITINETE - 002'), imovel('COML-001', 'SALA COMERCIAL 001'), imovel('IMO-009', 'Sobrado azul'), imovel('IMO-010', 'Kitnet 10', { tipo: 'Loja' })],
  inquilinos: [{ codigo: 'INQ-001', nome: 'Ana Inquilina' }],
  contratos: [{ codigo: 'CON-001', imovel: 'KIT-001', inquilino: 'INQ-001', inicio: '01/10/2026', prazoMeses: 12, aluguelAtual: 800, diaVencimento: 10, primeiroVencimento: '10/01/2027' }],
};

describe('tipo e unidade pelo nome curto', () => {
  it('reconhece o tipo pelo começo do nome', () => {
    expect(tipoPeloNome('KITINETE - 001 ')).toBe('Kitnet');
    expect(tipoPeloNome('Galpão 2')).toBe('Galpão ou depósito');
    expect(tipoPeloNome('Apto 302, Ed. Ipê')).toBe('Apartamento');
    expect(tipoPeloNome('Frente da igreja')).toBeUndefined();
    expect(tipoPeloNome('PADARIA - SALA COML 001')).toBe('Sala comercial');
    expect(tipoPeloNome('Casa da praia - lote 3')).toBe('Casa');
    // todo tipo deduzido existe na lista da planilha e do formulário
    for (const n of ['Kit 1', 'Ap 1', 'Sala 1', 'Loja 1', 'Depósito', 'Prédio', 'Lote', 'Chácara', 'Box 1', 'Casa']) expect(MODELO.listas.tipoImovel).toContain(tipoPeloNome(n));
  });

  it('só pega número que é da unidade', () => {
    expect(unidadePeloNome('KITINETE - 001 ')).toBe('001');
    expect(unidadePeloNome('SALA COMERCIAL 002')).toBe('002');
    expect(unidadePeloNome('Loja nº 2b')).toBe('2B');
    expect(unidadePeloNome('PADARIA - SALA COML 001')).toBe('001');
    expect(unidadePeloNome('Costureira - Sala Com. 3')).toBe('3');
    expect(unidadePeloNome('Padaria 24 horas')).toBeUndefined();
    expect(unidadePeloNome('Casa da Rua 7')).toBeUndefined();
    expect(unidadePeloNome('Casa 12 de Outubro')).toBeUndefined();
  });
});

describe('etiqueta do quadro', () => {
  it('mostra o nome que a pessoa deu, sem repetir tipo e número', () => {
    expect(nomeAlemDaUnidade('PADARIA - SALA COML 001')).toBe('PADARIA');
    expect(nomeAlemDaUnidade('Sala comercial da costureira')).toBe('Sala comercial da costureira');
    expect(nomeAlemDaUnidade('Apto 302, Ed. Ipê')).toBe('Ed. Ipê');
    expect(nomeAlemDaUnidade('Casa 12 de Outubro')).toBe('Casa 12 de Outubro');
    for (const n of ['KITINETE - 007', 'Kitnet 7', 'SALA COMERCIAL 002', '302', '', undefined]) expect(nomeAlemDaUnidade(n)).toBeUndefined();
  });

  it('nome sem número usa o do código próprio antes do da porta', () => {
    const im = (codigo: string) => ({ codigo, apelido: 'Sala da costureira', endereco: { numero: '50' } }) as Imovel;
    expect(numeroDaEtiqueta(im('COML-002'))).toBe('002');
    expect(numeroDaEtiqueta(im('IMO-002'))).toBe('50');
  });
});

describe('planilha com o Tipo em branco', () => {
  it('usa o nome curto, avisa, e cada etiqueta mostra a sua unidade', async () => {
    const { db, erros, avisos } = await importar(bancoVazio(), DADOS);
    expect(erros).toEqual([]);
    expect(db.imoveis.map((i) => [i.tipo, numeroDaEtiqueta(i)])).toEqual([
      ['Kitnet', '001'],
      ['Kitnet', '002'],
      ['Sala comercial', '001'],
      ['Casa', '50'],
      ['Loja', '10'],
    ]);
    expect(avisos.some((a) => a.texto.includes('Kitnet (2), Sala comercial (1), Casa (1)'))).toBe(true);
  });

  it('subir de novo conserta o que tinha entrado como Casa, e não mexe no tipo escolhido na tela', async () => {
    const { db } = await importar(bancoVazio(), DADOS);
    const antigo: Database = { ...db, imoveis: db.imoveis.map((i) => ({ ...i, tipo: i.codigo === 'KIT-002' ? 'Outro' : 'Casa' })) };
    const plano = await importar(antigo, DADOS);
    expect(plano.db.imoveis).toHaveLength(5);
    expect(plano.db.imoveis.map((i) => i.tipo)).toEqual(['Kitnet', 'Outro', 'Sala comercial', 'Casa', 'Loja']);
  });
});

describe('linha de pagamento deixada pronta', () => {
  it('só com contrato e mês não é erro nem pagamento', async () => {
    const plano = await importar(bancoVazio(), { ...DADOS, pagamentos: [{ contrato: 'CON-001', contratoNome: 'Ana Inquilina', mes: '01/2027' }] });
    expect(plano.erros).toEqual([]);
    expect(plano.db.pagamentos).toEqual([]);
    expect(plano.avisos.some((a) => a.aba === 'Pagamentos' && a.texto.includes('ainda não pago'))).toBe(true);
  });

  it('com valor e sem a data continua sendo erro', async () => {
    const plano = await importar(bancoVazio(), { ...DADOS, pagamentos: [{ contrato: 'CON-001', mes: '01/2027', valor: 800 }] });
    expect(plano.erros.map((e) => e.texto)).toEqual(['falta preencher "Pago em"']);
  });
});
