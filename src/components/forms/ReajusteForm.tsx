import { useState, type FormEvent } from 'react';
import { Camada } from '../Camada';
import { Campo, CampoDinheiro, CampoPct } from '../ui';
import { useAvisos } from '../Avisos';
import { useDb } from '../../data/store';
import { registrarReajuste } from '../../data/actions';
import { aluguelVigente, aplicarPct, imovel, pctTexto, pessoa, primeiroNome, proximoAniversario, reajusteDaVez, vencimentoDaParcela, numeroDaParcela } from '../../data/selectors';
import type { Id } from '../../data/types';
import { dataBR, hoje, mesChave, mesLongo } from '../../lib/dates';
import { moeda } from '../../lib/format';
import { acumulado12Meses, indiceDisponivel } from '../../services/indices';
import { linkWhatsApp, mensagemReajuste } from '../../lib/cobranca';
import { Icone } from '../Icone';

export function ReajusteForm({ contratoId, aoFechar }: { contratoId: Id; aoFechar: () => void }) {
  const db = useDb();
  const { avisar, erro } = useAvisos();
  const c = db.contratos.find((x) => x.id === contratoId)!;
  const hj = hoje();
  const daVez = reajusteDaVez(c, hj);
  const aniversario = daVez && !daVez.feito ? daVez.aniversario : proximoAniversario(c, hj);
  const aPartirPadrao = daVez && !daVez.feito ? daVez.aPartirDe : mesChave(vencimentoDaParcela(c, Math.max(1, numeroDaParcela(c, mesChave(aniversario)) + 1)));
  const [aPartirDe, setAPartirDe] = useState(aPartirPadrao);
  const atual = aluguelVigente(c, aPartirDe);
  const [pct, setPct] = useState<number | undefined>(undefined);
  const [valorNovo, setValorNovo] = useState<number | undefined>(undefined);
  const [fonte, setFonte] = useState('');
  const [buscando, setBuscando] = useState(false);
  const [feito, setFeito] = useState<{ texto: string } | null>(null);
  const inq = pessoa(db, c.inquilinoId);
  const im = imovel(db, c.imovelId);

  const novo = valorNovo ?? (pct != null ? atual + aplicarPct(atual, pct) : undefined);

  async function buscar() {
    setBuscando(true);
    try {
      const r = await acumulado12Meses(c.indice, mesChave(aniversario));
      setPct(r.percentual);
      setValorNovo(undefined);
      setFonte(`${r.texto}: ${pctTexto(r.percentual)} (Banco Central)`);
    } catch (e) {
      erro(e);
    } finally {
      setBuscando(false);
    }
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    try {
      if (novo == null) throw new Error('Informe o percentual ou o valor novo.');
      const percentual = pct ?? Math.round(((novo - atual) / atual) * 10000);
      registrarReajuste(contratoId, { aPartirDe, valorAnterior: atual, valorNovo: novo, indice: c.indice, percentual });
      avisar('Reajuste registrado');
      setFeito({
        texto: mensagemReajuste({
          escritorio: db.empresa.nome,
          nome: primeiroNome(inq),
          imovel: im?.apelido ?? '',
          indice: c.indice,
          pct: pctTexto(percentual),
          valorAntigo: atual,
          valorNovo: novo,
          aPartirDe,
        }),
      });
    } catch (e2) {
      erro(e2);
    }
  }

  if (feito) {
    return (
      <Camada
        aberta
        aoFechar={aoFechar}
        titulo="Avisar o inquilino"
        rodape={
          <>
            <button type="button" className="btn btn--secundario" onClick={aoFechar}>
              Fechar
            </button>
            <a className="btn btn--primario" href={linkWhatsApp(feito.texto, inq?.whatsapp || inq?.telefone)} target="_blank" rel="noopener noreferrer" onClick={aoFechar}>
              <Icone nome="conversa" /> Abrir no WhatsApp
            </a>
          </>
        }
      >
        <Campo rotulo="Mensagem (pode editar)">
          <textarea rows={9} value={feito.texto} onChange={(e) => setFeito({ texto: e.target.value })} />
        </Campo>
      </Camada>
    );
  }

  return (
    <Camada
      aberta
      aoFechar={aoFechar}
      sobretitulo={`${inq?.nome ?? ''} · ${im?.apelido ?? ''}`}
      titulo="Reajuste anual do aluguel"
      rodape={
        <>
          <button type="button" className="btn btn--secundario" onClick={aoFechar}>
            Cancelar
          </button>
          <button type="submit" form="form-reajuste" className="btn btn--primario" disabled={novo == null}>
            Registrar reajuste
          </button>
        </>
      }
    >
      <form id="form-reajuste" onSubmit={enviar}>
        <p style={{ marginBottom: 16 }}>
          Aniversário do contrato: <strong>{dataBR(aniversario)}</strong>. Índice: <strong>{c.indice}</strong>. Aluguel hoje: <strong className="num">{moeda(atual)}</strong>.
        </p>
        {indiceDisponivel(c.indice) && (
          <div style={{ marginBottom: 16 }}>
            <button type="button" className="btn btn--secundario" onClick={buscar} disabled={buscando}>
              <Icone nome="sincronizar" /> {buscando ? 'Buscando...' : `Buscar ${c.indice} acumulado no Banco Central`}
            </button>
            {fonte && <p className="mudo" style={{ fontSize: 13, marginTop: 6 }}>{fonte}</p>}
          </div>
        )}
        <div className="grade grade--3">
          <Campo rotulo="Percentual" dica="Negativo também vale (deflação)">
            <CampoPct
              key={fonte}
              valor={pct}
              aoMudar={(v) => {
                setPct(v);
                setValorNovo(undefined);
              }}
            />
          </Campo>
          <Campo rotulo="Aluguel novo">
            <CampoDinheiro valor={novo} aoMudar={setValorNovo} />
          </Campo>
          <Campo rotulo="Vale a partir do vencimento de">
            <input type="month" value={aPartirDe} onChange={(e) => setAPartirDe(e.target.value || aPartirPadrao)} />
          </Campo>
        </div>
        {novo != null && (
          <p className="nota" style={{ marginTop: 14 }}>
            De {moeda(atual)} para {moeda(novo)} ({novo >= atual ? '+' : '−'}
            {moeda(Math.abs(novo - atual))} por mês) a partir de {mesLongo(aPartirDe)}.
          </p>
        )}
      </form>
    </Camada>
  );
}
