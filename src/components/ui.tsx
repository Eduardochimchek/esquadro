// Peças pequenas de interface: campos, carimbos, vazio, menu, cabeçalho de página.

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Icone, type NomeIcone } from './Icone';
import { moeda, type Centavos } from '../lib/format';
import { centavosParaCampo, parsePct, pctParaCampo } from '../lib/numeros';
import { parseMoeda } from '../lib/format';
import type { StatusParcela } from '../data/selectors';
import { ROTULO_STATUS } from '../data/selectors';

export function Campo({ rotulo, dica, erro, children, className }: { rotulo: ReactNode; dica?: ReactNode; erro?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`campo${erro ? ' campo--erro' : ''}${className ? ` ${className}` : ''}`}>
      <span>{rotulo}</span>
      {children}
      {(erro || dica) && <small>{erro ?? dica}</small>}
    </label>
  );
}

/** Campo de dinheiro: o usuário digita "1.850,00"; o valor sai em centavos. */
export function CampoDinheiro({
  valor,
  aoMudar,
  id,
  obrigatorio,
  autoFocus,
  nome,
}: {
  valor: Centavos | undefined;
  aoMudar: (c: Centavos | undefined) => void;
  id?: string;
  obrigatorio?: boolean;
  autoFocus?: boolean;
  nome?: string;
}) {
  const [texto, setTexto] = useState(() => centavosParaCampo(valor));
  const ultimo = useRef(valor);
  useEffect(() => {
    if (valor !== ultimo.current) {
      setTexto(centavosParaCampo(valor));
      ultimo.current = valor;
    }
  }, [valor]);
  return (
    <span className="prefixado">
      <i>R$</i>
      <input
        id={id}
        name={nome}
        inputMode="decimal"
        className="num"
        value={texto}
        required={obrigatorio}
        autoFocus={autoFocus}
        autoComplete="off"
        onChange={(e) => {
          setTexto(e.target.value);
          const c = e.target.value.trim() ? parseMoeda(e.target.value) : undefined;
          ultimo.current = c;
          aoMudar(c);
        }}
        onBlur={() => setTexto(centavosParaCampo(ultimo.current))}
      />
    </span>
  );
}

export function CampoPct({ valor, aoMudar, nome }: { valor: number | undefined; aoMudar: (p: number | undefined) => void; nome?: string }) {
  const [texto, setTexto] = useState(() => pctParaCampo(valor));
  return (
    <span className="sufixado">
      <input
        inputMode="decimal"
        className="num"
        name={nome}
        value={texto}
        autoComplete="off"
        onChange={(e) => {
          setTexto(e.target.value);
          aoMudar(parsePct(e.target.value));
        }}
      />
      <i>%</i>
    </span>
  );
}

const NIVEL_STATUS: Record<StatusParcela, string> = {
  pago: 'ok',
  atrasado: 'critico',
  hoje: 'atencao',
  parcial: 'atencao',
  aberto: 'mudo',
};

export function CarimboStatus({ status, dias }: { status: StatusParcela; dias?: number }) {
  return (
    <span className={`carimbo carimbo--${NIVEL_STATUS[status]}`}>
      {status === 'pago' && <Icone nome="check" tam={14} traco={2.2} />}
      {ROTULO_STATUS[status]}
      {status === 'atrasado' && dias ? ` ${dias}d` : ''}
    </span>
  );
}

export function Carimbo({ nivel = 'mudo', children }: { nivel?: 'critico' | 'atencao' | 'ok' | 'mudo' | 'neutro'; children: ReactNode }) {
  return <span className={`carimbo${nivel === 'neutro' ? '' : ` carimbo--${nivel}`}`}>{children}</span>;
}

export function Dinheiro({ valor, className }: { valor: Centavos; className?: string }) {
  return <span className={`num${className ? ` ${className}` : ''}`}>{moeda(valor)}</span>;
}

export function Vazio({ titulo, texto, acoes, icone }: { titulo: string; texto?: ReactNode; acoes?: ReactNode; icone?: NomeIcone }) {
  return (
    <div className="vazio">
      {icone && <Icone nome={icone} tam={30} traco={1.3} className="mudo" />}
      <h3>{titulo}</h3>
      {texto && <p>{texto}</p>}
      {acoes && <div className="vazio__acoes">{acoes}</div>}
    </div>
  );
}

export function Cabecalho({ titulo, sobre, acoes, voltar }: { titulo: ReactNode; sobre?: ReactNode; acoes?: ReactNode; voltar?: { para: string; rotulo: string } }) {
  return (
    <header className="pagina__cabeca">
      <div className="pagina__titulo">
        {voltar && (
          <Link to={voltar.para} className="voltar">
            <Icone nome="esquerda" tam={16} /> {voltar.rotulo}
          </Link>
        )}
        <h1>{titulo}</h1>
        {sobre && <p className="pagina__sobre">{sobre}</p>}
      </div>
      {acoes && <div className="pagina__acoes">{acoes}</div>}
    </header>
  );
}

/** Menu de "mais ações" com teclado e clique fora. */
export function Menu({ rotulo, itens, icone = 'pontos', texto }: { rotulo: string; texto?: string; icone?: NomeIcone; itens: ({ rotulo: string; icone?: NomeIcone; acao: () => void; perigo?: boolean } | false | null | undefined)[] }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setAberto(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto]);
  const lista = itens.filter(Boolean) as { rotulo: string; icone?: NomeIcone; acao: () => void; perigo?: boolean }[];
  return (
    <div className="menu" ref={ref}>
      <button
        type="button"
        className={`btn btn--secundario${texto ? '' : ' btn--icone'}`}
        aria-label={texto ? undefined : rotulo}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-controls={id}
        onClick={() => setAberto((a) => !a)}
      >
        <Icone nome={icone} />
        {texto}
      </button>
      {aberto && (
        <ul className="menu__lista" role="menu" id={id}>
          {lista.map((i) => (
            <li key={i.rotulo} role="none">
              <button
                type="button"
                role="menuitem"
                className={i.perigo ? 'perigo' : undefined}
                onClick={() => {
                  setAberto(false);
                  i.acao();
                }}
              >
                {i.icone && <Icone nome={i.icone} />}
                {i.rotulo}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  if (children == null || children === '' || children === false) return null;
  return (
    <div>
      <dt>{rotulo}</dt>
      <dd>{children}</dd>
    </div>
  );
}
