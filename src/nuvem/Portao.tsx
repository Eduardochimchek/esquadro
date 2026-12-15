// Porta da versão online: pede e-mail e senha, abre o escritório e só então mostra o sistema.
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useAvisos } from '../components/Avisos';
import { Campo } from '../components/ui';
import { MarcaEsquadro } from '../layout/Shell';
import { abrirEscritorio, entrar, SemEscritorio, supabase } from './cliente';

type Fase = { f: 'abrindo' } | { f: 'entrar' } | { f: 'sem-escritorio' } | { f: 'falhou'; motivo: string } | { f: 'pronto' };

export default function Portao({ children }: { children: ReactNode }) {
  const { avisar } = useAvisos();
  const [usuario, setUsuario] = useState<string | null | undefined>(undefined);
  const [fase, setFase] = useState<Fase>({ f: 'abrindo' });
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_, sessao) => setUsuario(sessao?.user.id ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (usuario === undefined) return;
    if (usuario === null) {
      setFase({ f: 'entrar' });
      return;
    }
    let vivo = true;
    let desligar: (() => void) | undefined;
    setFase({ f: 'abrindo' });
    abrirEscritorio((texto) => avisar(texto, { tipo: 'erro', duracao: 15000 })).then(
      (d) => {
        if (!vivo) return d();
        desligar = d;
        setFase({ f: 'pronto' });
      },
      (e) => vivo && setFase(e instanceof SemEscritorio ? { f: 'sem-escritorio' } : { f: 'falhou', motivo: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      vivo = false;
      desligar?.();
    };
  }, [usuario, tentativa, avisar]);

  const sair = useCallback(() => void supabase.auth.signOut({ scope: 'local' }), []);

  if (fase.f === 'pronto' && usuario) return children;
  return (
    <main className="boas-vindas">
      <div className="boas-vindas__folha entrada">
        <div className="boas-vindas__marca">
          <MarcaEsquadro tam={44} />
        </div>
        {fase.f === 'abrindo' && <p className="boas-vindas__lede entrada__espera" role="status">Abrindo o escritório...</p>}
        {fase.f === 'entrar' && <Entrar />}
        {fase.f === 'sem-escritorio' && (
          <>
            <h1>Falta liberar o seu acesso.</h1>
            <p className="boas-vindas__lede">Seu login existe, mas ainda não está ligado a nenhum escritório. Peça a liberação a quem cuida do sistema.</p>
            <button type="button" className="btn btn--secundario" onClick={sair}>
              Entrar com outro e-mail
            </button>
          </>
        )}
        {fase.f === 'falhou' && (
          <>
            <h1>Não consegui abrir o escritório.</h1>
            <p className="boas-vindas__lede">Confira a internet e tente de novo. Se continuar, avise quem cuida do sistema: os dados estão guardados no servidor.</p>
            <p className="mudo">{fase.motivo}</p>
            <div className="linha-botoes">
              <button type="button" className="btn btn--primario" onClick={() => setTentativa((t) => t + 1)}>
                Tentar de novo
              </button>
              <button type="button" className="btn btn--fantasma" onClick={sair}>
                Sair
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}

function Entrar() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [problema, setProblema] = useState('');

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setProblema('');
    try {
      await entrar(email, senha);
    } catch (x) {
      setProblema(x instanceof Error ? x.message : String(x));
      setOcupado(false);
    }
  }

  return (
    <>
      <h1>Entre no escritório.</h1>
      <p className="boas-vindas__lede">Use o e-mail e a senha que você recebeu.</p>
      <form onSubmit={enviar} className="entrada__campos">
        <Campo rotulo="E-mail">
          <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </Campo>
        <Campo rotulo="Senha">
          <input type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
        </Campo>
        {problema && (
          <p className="faixa faixa--critico" role="alert">
            {problema}
          </p>
        )}
        <button type="submit" className="btn btn--primario" disabled={ocupado}>
          {ocupado ? 'Entrando...' : 'Entrar'}
        </button>
      </form>
      <p className="boas-vindas__rodape mudo">Esqueceu a senha? Peça uma nova a quem cuida do sistema.</p>
    </>
  );
}
