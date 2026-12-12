// Central de diálogos globais: qualquer tela abre um formulário com abrir({ tipo: ... }).

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Camada } from './Camada';
import type { CategoriaDocumento, Id, Mes, Papel } from '../data/types';
import { PessoaForm } from './forms/PessoaForm';
import { ImovelForm } from './forms/ImovelForm';
import { ContratoForm } from './forms/ContratoForm';
import { PagamentoForm } from './forms/PagamentoForm';
import { ReajusteForm } from './forms/ReajusteForm';
import { EncerrarForm, RenovarForm } from './forms/EncerrarForm';
import { AvulsoForm } from './forms/AvulsoForm';
import { CobrarDialog } from './forms/CobrarDialog';
import { DocumentoForm } from './forms/DocumentoForm';

export type Acao =
  | { tipo: 'pessoa'; id?: Id; papel?: Papel; aoSalvar?: (id: Id) => void }
  | { tipo: 'imovel'; id?: Id; proprietarioId?: Id; aoSalvar?: (id: Id) => void }
  | { tipo: 'contrato'; id?: Id; imovelId?: Id; inquilinoId?: Id }
  | { tipo: 'pagamento'; contratoId: Id; ref: Mes }
  | { tipo: 'reajuste'; contratoId: Id }
  | { tipo: 'encerrar'; contratoId: Id }
  | { tipo: 'renovar'; contratoId: Id }
  | { tipo: 'avulso'; contratoId: Id; ref?: Mes }
  | { tipo: 'cobrar'; contratoId: Id; ref: Mes }
  | { tipo: 'documento'; pessoaId?: Id; contratoId?: Id; imovelId?: Id; categoria?: CategoriaDocumento; arquivos?: File[] };

interface Confirmacao {
  titulo: string;
  texto: ReactNode;
  botao: string;
  perigo?: boolean;
  resolver: (ok: boolean) => void;
}

interface Api {
  abrir: (a: Acao) => void;
  fechar: () => void;
  confirmar: (p: Omit<Confirmacao, 'resolver'>) => Promise<boolean>;
}

const Ctx = createContext<Api | null>(null);

export function useAcoes(): Api {
  const api = useContext(Ctx);
  if (!api) throw new Error('useAcoes fora do ProvedorAcoes');
  return api;
}

export function ProvedorAcoes({ children }: { children: ReactNode }) {
  // pilha: um formulário pode abrir outro (ex.: cadastrar inquilino de dentro do contrato)
  const [pilha, setPilha] = useState<Acao[]>([]);
  const [confirmacao, setConfirmacao] = useState<Confirmacao | null>(null);
  const resolverRef = useRef<((ok: boolean) => void) | null>(null);

  const abrir = useCallback((a: Acao) => setPilha((p) => [...p, a]), []);
  const fechar = useCallback(() => setPilha((p) => p.slice(0, -1)), []);
  const confirmar = useCallback(
    (p: Omit<Confirmacao, 'resolver'>) =>
      new Promise<boolean>((resolve) => {
        resolverRef.current = resolve;
        setConfirmacao({ ...p, resolver: resolve });
      }),
    [],
  );
  const responder = (ok: boolean) => {
    resolverRef.current?.(ok);
    resolverRef.current = null;
    setConfirmacao(null);
  };

  const api = useMemo(() => ({ abrir, fechar, confirmar }), [abrir, fechar, confirmar]);

  return (
    <Ctx.Provider value={api}>
      {children}
      {pilha.map((a, i) => (
        <Dialogo key={i} acao={a} aoFechar={fechar} />
      ))}
      <Camada
        aberta={!!confirmacao}
        aoFechar={() => responder(false)}
        titulo={confirmacao?.titulo}
        rodape={
          <>
            <button type="button" className="btn btn--secundario" onClick={() => responder(false)}>
              Voltar
            </button>
            <button type="button" className={`btn ${confirmacao?.perigo ? 'btn--perigo' : 'btn--primario'}`} onClick={() => responder(true)} autoFocus>
              {confirmacao?.botao}
            </button>
          </>
        }
      >
        <div style={{ maxWidth: '60ch' }}>{confirmacao?.texto}</div>
      </Camada>
    </Ctx.Provider>
  );
}

function Dialogo({ acao, aoFechar }: { acao: Acao; aoFechar: () => void }) {
  switch (acao.tipo) {
    case 'pessoa':
      return <PessoaForm id={acao.id} papel={acao.papel} aoSalvar={acao.aoSalvar} aoFechar={aoFechar} />;
    case 'imovel':
      return <ImovelForm id={acao.id} proprietarioId={acao.proprietarioId} aoSalvar={acao.aoSalvar} aoFechar={aoFechar} />;
    case 'contrato':
      return <ContratoForm id={acao.id} imovelId={acao.imovelId} inquilinoId={acao.inquilinoId} aoFechar={aoFechar} />;
    case 'pagamento':
      return <PagamentoForm contratoId={acao.contratoId} refMes={acao.ref} aoFechar={aoFechar} />;
    case 'reajuste':
      return <ReajusteForm contratoId={acao.contratoId} aoFechar={aoFechar} />;
    case 'encerrar':
      return <EncerrarForm contratoId={acao.contratoId} aoFechar={aoFechar} />;
    case 'renovar':
      return <RenovarForm contratoId={acao.contratoId} aoFechar={aoFechar} />;
    case 'avulso':
      return <AvulsoForm contratoId={acao.contratoId} refMes={acao.ref} aoFechar={aoFechar} />;
    case 'cobrar':
      return <CobrarDialog contratoId={acao.contratoId} refMes={acao.ref} aoFechar={aoFechar} />;
    case 'documento':
      return <DocumentoForm alvo={acao} aoFechar={aoFechar} />;
  }
}
