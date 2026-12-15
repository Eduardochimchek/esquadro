// Leva para o servidor o que muda na tela e traz o que os outros mudaram.
// A tela responde na hora; o envio vai logo atrás, um lote de cada vez, na ordem.
// Se outra pessoa gravou no meio: mexeu em outra coisa, junta; mexeu na mesma, vale a dela e avisa.

import type { Database } from '../data/types';
import { aplicar, diferenca, montar, mudancasComoDiferenca, seCruzam, semDiferenca, type Diferenca, type RegistroServidor } from './registros';

export interface Servidor {
  ler(desde: number): Promise<{ versao: number; registros: RegistroServidor[] }>;
  /** ok = false: alguém gravou depois da versão `base` */
  gravar(lote: { id: string; base: number; dif: Diferenca }): Promise<{ ok: boolean; versao: number }>;
}

/** O servidor respondeu que não (sem acesso, dado recusado). Qualquer outro erro é falta de conexão. */
export class Recusado extends Error {}

export type Estado = 'salvo' | 'salvando' | 'sem-conexao' | 'recusado';

interface Opcoes {
  mostrar: (db: Database) => void;
  aoMudarEstado?: (e: Estado, detalhe?: string) => void;
  /** a mudança daqui foi desfeita porque outra pessoa mexeu na mesma coisa */
  aoDesfazer?: () => void;
  /** tudo o que estava pendente chegou ao servidor */
  aoSalvar?: (db: Database) => void;
  novoId?: () => string;
  agendar?: (fn: () => void, ms: number) => void;
}

export class Sincronizador {
  private servidor: Servidor;
  private o: Opcoes;
  private confirmado!: Database;
  private atual!: Database;
  private versao = 0;
  private lote: { id: string; base: number; dif: Diferenca; alvo: Database } | null = null;
  private enviando = false;
  private tentativas = 0;
  private parado = false;
  estado: Estado = 'salvo';
  /** quantas vezes entrou mudança de outra pessoa (um "Desfazer" antigo não pode apagar o que é dela) */
  deFora = 0;

  constructor(servidor: Servidor, opcoes: Opcoes) {
    this.servidor = servidor;
    this.o = opcoes;
  }

  async iniciar(): Promise<Database> {
    const r = await this.servidor.ler(0);
    this.versao = r.versao;
    this.confirmado = this.atual = montar(r.registros);
    return this.atual;
  }

  get pendente(): boolean {
    return this.atual !== this.confirmado;
  }

  parar(): void {
    this.parado = true;
  }

  /** A tela mudou o banco. */
  mudou(db: Database): void {
    this.atual = db;
    void this.enviar();
  }

  /** Traz o que os outros mudaram (de tempos em tempos e ao voltar para a aba). */
  async buscar(): Promise<void> {
    if (this.parado || this.enviando) return;
    if (this.pendente) return this.enviar();
    const r = await this.servidor.ler(this.versao).catch(() => null);
    // mudou aqui enquanto buscava: o envio resolve
    if (!r || this.parado || this.enviando || this.pendente || r.versao <= this.versao) return;
    this.receber(aplicar(this.confirmado, mudancasComoDiferenca(r.registros)), r.versao);
    this.atual = this.confirmado;
    this.o.mostrar(this.atual);
  }

  private receber(db: Database, versao: number) {
    this.confirmado = db;
    this.versao = versao;
    this.deFora++;
  }

  private mudarEstado(e: Estado, detalhe?: string) {
    this.estado = e;
    this.o.aoMudarEstado?.(e, detalhe);
  }

  async enviar(): Promise<void> {
    if (this.enviando || this.parado) return;
    this.enviando = true;
    try {
      while (!this.parado) {
        if (!this.lote) {
          const alvo = this.atual;
          const dif = diferenca(this.confirmado, alvo);
          if (semDiferenca(dif)) {
            this.confirmado = alvo;
            this.tentativas = 0;
            this.mudarEstado('salvo');
            this.o.aoSalvar?.(alvo);
            return;
          }
          this.lote = { id: (this.o.novoId ?? (() => crypto.randomUUID()))(), base: this.versao, dif, alvo };
        }
        if (this.estado === 'salvo') this.mudarEstado('salvando');
        // se a resposta se perder, o mesmo lote (mesmo id) vai de novo e o servidor não grava duas vezes
        const r = await this.servidor.gravar(this.lote);
        if (r.ok) {
          this.confirmado = this.lote.alvo;
          this.versao = r.versao;
          this.lote = null;
          continue;
        }
        const deles = await this.servidor.ler(this.versao);
        const mudancas = mudancasComoDiferenca(deles.registros);
        const antes = this.confirmado;
        const minha = diferenca(antes, this.atual);
        this.lote = null;
        this.receber(aplicar(antes, mudancas), deles.versao);
        if (seCruzam(minha, mudancas, antes)) {
          this.atual = this.confirmado;
          this.o.mostrar(this.atual);
          this.o.aoDesfazer?.();
        } else {
          this.atual = aplicar(this.confirmado, minha);
          this.o.mostrar(this.atual);
        }
      }
    } catch (e) {
      this.mudarEstado(e instanceof Recusado ? 'recusado' : 'sem-conexao', e instanceof Error ? e.message : undefined);
      const espera = Math.min(30_000, 2000 * 2 ** this.tentativas++);
      (this.o.agendar ?? ((fn, ms) => void setTimeout(fn, ms)))(() => void this.enviar(), espera);
    } finally {
      this.enviando = false;
    }
  }
}
