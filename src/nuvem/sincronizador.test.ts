// Sincronização com um servidor de mentira: duas pessoas, internet caindo e resposta perdida.
import { describe, expect, it } from 'vitest';
import { bancoDeExemplo } from '../data/exemplo';
import { bancoVazio, normalizar } from '../data/store';
import type { Contrato, Database, Pagamento, Pessoa } from '../data/types';
import { aplicar, diferenca, montar, mudancasComoDiferenca, seCruzam, semDiferenca, type RegistroServidor } from './registros';
import { Recusado, Sincronizador, type Estado, type Servidor } from './sincronizador';

const pessoa = (id: string, extra: Partial<Pessoa> = {}): Pessoa => ({ id, papeis: ['inquilino'], tipo: 'PF', nome: `Pessoa ${id}`, criadoEm: '', ...extra });
const pagamento = (id: string, contratoId: string): Pagamento => ({ id, contratoId, ref: '2026-12', data: '2026-12-10', valor: 100000, multa: 0, juros: 0, desconto: 0, forma: 'PIX', criadoEm: '' });
const contrato = (id: string, imovelId: string, inquilinoId: string) => ({ id, imovelId, inquilinoId, fiadorIds: [], encargos: [], reajustes: [] }) as unknown as Contrato;

/** Mesmas regras do gravar_lote e do ler_mudancas do banco. */
class ServidorFalso implements Servidor {
  versao = 0;
  linhas = new Map<string, RegistroServidor & { versao: number; ordem: number }>();
  lotes = new Map<string, number>();
  gravacoes = 0;
  falhar: 'antes' | 'depois' | 'recusa' | null = null;
  async ler(desde: number) {
    const registros = [...this.linhas.values()].filter((r) => r.versao > desde && (desde > 0 || !r.excluido)).sort((a, b) => a.ordem - b.ordem);
    return structuredClone({ versao: this.versao, registros });
  }
  async gravar({ id, base, dif }: Parameters<Servidor['gravar']>[0]) {
    if (this.falhar === 'recusa') throw new Recusado('sem acesso');
    if (this.falhar === 'antes') throw new Error('sem internet');
    if (this.lotes.has(id)) return { ok: true, versao: this.lotes.get(id)! };
    if (base !== this.versao) return { ok: false, versao: this.versao };
    this.versao++;
    this.gravacoes++;
    for (const r of dif.gravar) {
      const k = `${r.colecao}/${r.id}`;
      this.linhas.set(k, { ...structuredClone(r), excluido: false, versao: this.versao, ordem: this.linhas.get(k)?.ordem ?? this.linhas.size });
    }
    for (const r of dif.apagar) {
      const k = `${r.colecao}/${r.id}`;
      const velho = this.linhas.get(k);
      if (velho) this.linhas.set(k, { ...velho, dados: {}, excluido: true, versao: this.versao });
    }
    this.lotes.set(id, this.versao);
    if (this.falhar === 'depois') throw new Error('a resposta se perdeu');
    return { ok: true, versao: this.versao };
  }
}

async function aparelho(servidor: Servidor) {
  const a = { tela: bancoVazio(), desfeitas: 0, estados: [] as Estado[], espera: null as (() => void) | null };
  const sinc = new Sincronizador(servidor, {
    mostrar: (db) => (a.tela = db),
    aoDesfazer: () => a.desfeitas++,
    aoMudarEstado: (e) => a.estados.push(e),
    agendar: (fn) => (a.espera = fn),
  });
  a.tela = await sinc.iniciar();
  return Object.assign(a, {
    sinc,
    mudar(fn: (db: Database) => Database) {
      a.tela = fn(a.tela);
      sinc.mudou(a.tela);
    },
  });
}
const assentar = () => new Promise((r) => setTimeout(r, 5));
const comPessoa = (p: Pessoa) => (db: Database) => ({ ...db, pessoas: [...db.pessoas.filter((x) => x.id !== p.id), p] });
const comPagamento = (p: Pagamento) => (db: Database) => ({ ...db, pagamentos: [...db.pagamentos, p] });

describe('registros', () => {
  it('o banco de exemplo inteiro vai e volta igual', () => {
    const db = normalizar(bancoDeExemplo('2026-12-15'));
    const registros = diferenca(bancoVazio(), db).gravar.map((r) => ({ ...r, excluido: false }));
    const volta = montar(JSON.parse(JSON.stringify(registros)));
    expect(diferenca(db, volta)).toEqual({ gravar: [], apagar: [] });
    expect(volta.contratos.map((c) => c.id)).toEqual(db.contratos.map((c) => c.id));
    expect(volta.atividades.map((a) => a.quando)).toEqual([...volta.atividades.map((a) => a.quando)].sort().reverse());
  });

  it('campos em outra ordem não contam como mudança', () => {
    const a = { ...bancoVazio(), pessoas: [pessoa('p1')] };
    const b = { ...bancoVazio(), pessoas: [Object.fromEntries(Object.entries(pessoa('p1')).reverse()) as unknown as Pessoa] };
    expect(semDiferenca(diferenca(a, b))).toBe(true);
  });

  it('cruza: mesmo contrato, mesmo imóvel, mesmo CPF e quem foi excluído', () => {
    const base: Database = { ...bancoVazio(), pessoas: [pessoa('p1'), pessoa('p2')], contratos: [contrato('c1', 'i1', 'p1'), contrato('c2', 'i2', 'p2')] };
    const d = (fn: (db: Database) => Database) => diferenca(base, fn(base));
    expect(seCruzam(d(comPagamento(pagamento('a', 'c1'))), d(comPagamento(pagamento('b', 'c1'))), base)).toBe(true);
    expect(seCruzam(d(comPagamento(pagamento('a', 'c1'))), d(comPagamento(pagamento('b', 'c2'))), base)).toBe(false);
    const alugar = (id: string) => (db: Database) => ({ ...db, contratos: [...db.contratos, contrato(id, 'i3', 'p1')] });
    expect(seCruzam(d(alugar('c3')), d(alugar('c4')), base)).toBe(true);
    expect(seCruzam(d(comPessoa(pessoa('x', { documento: '1' }))), d(comPessoa(pessoa('y', { documento: '1' }))), base)).toBe(true);
    expect(seCruzam(d(alugar('c3')), d((db) => ({ ...db, pessoas: db.pessoas.filter((p) => p.id !== 'p1') })), base)).toBe(true);
  });

  it('aplicar não muta e mantém o que não mudou', () => {
    const base = { ...bancoVazio(), pessoas: [pessoa('p1')] };
    const novo = aplicar(base, mudancasComoDiferenca([{ colecao: 'pessoas', id: 'p1', dados: {}, excluido: true }]));
    expect(novo.pessoas).toEqual([]);
    expect(base.pessoas).toHaveLength(1);
  });
});

describe('sincronizador', () => {
  it('o que um lança o outro vê, e o que um exclui some do outro', async () => {
    const s = new ServidorFalso();
    const a = await aparelho(s);
    const b = await aparelho(s);
    a.mudar(comPessoa(pessoa('p1')));
    await assentar();
    await b.sinc.buscar();
    expect(b.tela.pessoas.map((p) => p.id)).toEqual(['p1']);
    b.mudar((db) => ({ ...db, pessoas: [] }));
    await assentar();
    await a.sinc.buscar();
    expect(a.tela.pessoas).toEqual([]);
    expect((await aparelho(s)).tela.pessoas).toEqual([]);
    expect(a.sinc.deFora).toBe(1);
  });

  it('várias mudanças seguidas chegam todas, na ordem', async () => {
    const s = new ServidorFalso();
    const a = await aparelho(s);
    for (let i = 0; i < 20; i++) a.mudar(comPessoa(pessoa(`p${i}`)));
    await assentar();
    expect((await aparelho(s)).tela.pessoas).toHaveLength(20);
    expect(a.sinc.pendente).toBe(false);
    expect(a.estados.at(-1)).toBe('salvo');
  });

  it('ao mesmo tempo em contratos diferentes: entram os dois', async () => {
    const s = new ServidorFalso();
    const a = await aparelho(s);
    const b = await aparelho(s);
    a.mudar(comPagamento(pagamento('x', 'c1')));
    await assentar();
    b.mudar(comPagamento(pagamento('y', 'c2')));
    await assentar();
    expect(b.desfeitas).toBe(0);
    expect(b.tela.pagamentos.map((p) => p.id).sort()).toEqual(['x', 'y']);
    expect((await aparelho(s)).tela.pagamentos).toHaveLength(2);
  });

  it('os dois recebem o mesmo aluguel: fica um só e o segundo é avisado', async () => {
    const s = new ServidorFalso();
    const a = await aparelho(s);
    const b = await aparelho(s);
    a.mudar(comPagamento(pagamento('x', 'c1')));
    await assentar();
    b.mudar(comPagamento(pagamento('y', 'c1')));
    await assentar();
    expect(b.desfeitas).toBe(1);
    expect(b.tela.pagamentos.map((p) => p.id)).toEqual(['x']);
    expect((await aparelho(s)).tela.pagamentos.map((p) => p.id)).toEqual(['x']);
    expect(b.sinc.pendente).toBe(false);
  });

  it('sem internet guarda, avisa e manda depois', async () => {
    const s = new ServidorFalso();
    const a = await aparelho(s);
    s.falhar = 'antes';
    a.mudar(comPessoa(pessoa('p1')));
    await assentar();
    a.mudar(comPessoa(pessoa('p2')));
    await assentar();
    expect(a.sinc.estado).toBe('sem-conexao');
    expect(a.sinc.pendente).toBe(true);
    s.falhar = null;
    a.espera!();
    await assentar();
    expect(a.sinc.estado).toBe('salvo');
    expect((await aparelho(s)).tela.pessoas).toHaveLength(2);
  });

  it('resposta perdida: o mesmo lote vai de novo e não grava duas vezes', async () => {
    const s = new ServidorFalso();
    const a = await aparelho(s);
    s.falhar = 'depois';
    a.mudar(comPagamento(pagamento('x', 'c1')));
    await assentar();
    s.falhar = null;
    a.espera!();
    await assentar();
    expect(s.gravacoes).toBe(1);
    expect(a.desfeitas).toBe(0);
    expect(a.sinc.estado).toBe('salvo');
  });

  it('recusa do servidor aparece como recusa, não como falta de internet', async () => {
    const s = new ServidorFalso();
    const a = await aparelho(s);
    s.falhar = 'recusa';
    a.mudar(comPessoa(pessoa('p1')));
    await assentar();
    expect(a.sinc.estado).toBe('recusado');
  });
});
