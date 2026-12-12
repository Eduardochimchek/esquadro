import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useDb } from '../data/store';
import { cobrancasDoMes, enderecoCurto, ORDEM_STATUS, parcelasEmAtraso, type LinhaDoMes } from '../data/selectors';
import { addMesesChave, dataBR, diaMes, hoje, mesChave, mesLongoTitulo } from '../lib/dates';
import { moeda } from '../lib/format';
import { useAcoes } from '../components/Acoes';
import { Icone } from '../components/Icone';
import { Cabecalho, CarimboStatus, Vazio } from '../components/ui';

type Filtro = 'todos' | 'atrasado' | 'aberto' | 'pago';

function Acoes({ l }: { l: LinhaDoMes }) {
  const { abrir } = useAcoes();
  const p = l.parcela;
  return (
    <div className="acoes-linha">
      {p.status !== 'pago' && (
        <>
          <button type="button" className="btn btn--secundario btn--p" onClick={() => abrir({ tipo: 'pagamento', contratoId: l.contrato.id, ref: p.ref })}>
            Recebi
          </button>
          <button type="button" className="btn btn--fantasma btn--p btn--icone" aria-label={`Mandar mensagem para ${l.inquilino?.nome ?? 'inquilino'}`} title="Mensagem no WhatsApp" onClick={() => abrir({ tipo: 'cobrar', contratoId: l.contrato.id, ref: p.ref })}>
            <Icone nome="conversa" tam={17} />
          </button>
        </>
      )}
      {p.recebido > 0 && (
        <Link to={`/recibo/${l.contrato.id}/${p.ref}`} className="btn btn--fantasma btn--p">
          <Icone nome="imprimir" tam={16} /> Recibo
        </Link>
      )}
    </div>
  );
}

function Tabela({ linhas, mostrarMes }: { linhas: LinhaDoMes[]; mostrarMes?: boolean }) {
  return (
    <>
      <div className="tabela-rolagem so-largo">
        <table className="tabela">
          <thead>
            <tr>
              <th>Vence</th>
              <th>Inquilino e imóvel</th>
              <th className="dir">Valor</th>
              <th>Situação</th>
              <th>Pago</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const p = l.parcela;
              return (
                <tr key={`${l.contrato.id}:${p.ref}`}>
                  <td className="num" style={{ whiteSpace: 'nowrap' }}>
                    {mostrarMes ? dataBR(p.vencimento) : diaMes(p.vencimento)}
                  </td>
                  <td>
                    <Link to={`/contratos/${l.contrato.id}`}>{l.inquilino?.nome ?? 'Sem inquilino'}</Link>
                    <span className="sub">
                      {l.imovel?.apelido}
                      {p.aposPrazo ? ', contrato fora do prazo' : ''}
                    </span>
                  </td>
                  <td className="dir num">
                    {moeda(p.devido)}
                    {p.saldo > 0 && p.saldo < p.devido && <span className="sub">falta {moeda(p.saldo)}</span>}
                  </td>
                  <td>
                    <CarimboStatus status={p.status} dias={p.diasAtraso} />
                  </td>
                  <td className="num">{p.ultimoPagamento ? diaMes(p.ultimoPagamento) : '-'}</td>
                  <td>
                    <Acoes l={l} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul className="linhas so-estreito cartoes-aluguel">
        {linhas.map((l) => {
          const p = l.parcela;
          return (
            <li key={`${l.contrato.id}:${p.ref}`}>
              <div className="cartao-aluguel__topo">
                <Link to={`/contratos/${l.contrato.id}`}>{l.inquilino?.nome ?? 'Sem inquilino'}</Link>
                <strong className="num">{moeda(p.devido)}</strong>
              </div>
              <div className="cartao-aluguel__meio">
                <span>{l.imovel ? enderecoCurto(l.imovel.endereco) || l.imovel.apelido : ''}</span>
                <span className="num">vence {dataBR(p.vencimento)}</span>
              </div>
              <div className="cartao-aluguel__fim">
                <CarimboStatus status={p.status} dias={p.diasAtraso} />
                <Acoes l={l} />
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function Alugueis() {
  const db = useDb();
  const hj = hoje();
  const [params, setParams] = useSearchParams();
  const mes = /^\d{4}-\d{2}$/.test(params.get('m') ?? '') ? params.get('m')! : mesChave(hj);
  const filtro = (params.get('f') as Filtro) || 'todos';
  const linhas = useMemo(() => cobrancasDoMes(db, mes, hj).sort((a, b) => ORDEM_STATUS[a.parcela.status] - ORDEM_STATUS[b.parcela.status] || a.parcela.vencimento.localeCompare(b.parcela.vencimento)), [db, mes, hj]);
  const atrasadosAntes = useMemo(() => parcelasEmAtraso(db, hj).filter((l) => l.parcela.ref < mes), [db, hj, mes]);

  const ir = (m: string) => setParams((p) => {
    const n = new URLSearchParams(p);
    n.set('m', m);
    return n;
  });
  const filtrar = (f: Filtro) => setParams((p) => {
    const n = new URLSearchParams(p);
    if (f === 'todos') n.delete('f');
    else n.set('f', f);
    return n;
  });

  const conta = {
    todos: linhas.length,
    atrasado: linhas.filter((l) => l.parcela.status === 'atrasado').length,
    aberto: linhas.filter((l) => ['aberto', 'hoje', 'parcial'].includes(l.parcela.status)).length,
    pago: linhas.filter((l) => l.parcela.status === 'pago').length,
  };
  const visiveis = linhas.filter((l) =>
    filtro === 'todos' ? true : filtro === 'atrasado' ? l.parcela.status === 'atrasado' : filtro === 'pago' ? l.parcela.status === 'pago' : ['aberto', 'hoje', 'parcial'].includes(l.parcela.status),
  );
  const previsto = linhas.reduce((s, l) => s + l.parcela.devido, 0);
  const recebido = linhas.reduce((s, l) => s + l.parcela.recebido, 0);
  const falta = linhas.reduce((s, l) => s + l.parcela.saldo, 0);

  return (
    <div className="pagina">
      <Cabecalho
        titulo="Aluguéis"
        sobre="Quem pagou, quem está devendo e o que vence no mês."
        acoes={
          <div className="seletor-mes">
            <button type="button" className="btn btn--secundario btn--icone" aria-label="Mês anterior" onClick={() => ir(addMesesChave(mes, -1))}>
              <Icone nome="esquerda" />
            </button>
            <strong>{mesLongoTitulo(mes)}</strong>
            <button type="button" className="btn btn--secundario btn--icone" aria-label="Próximo mês" onClick={() => ir(addMesesChave(mes, 1))}>
              <Icone nome="direita" />
            </button>
          </div>
        }
      />

      {atrasadosAntes.length > 0 && (
        <section className="ficha ficha--alerta" aria-labelledby="t-antes">
          <div className="ficha__titulo">
            <h2 id="t-antes">Ainda em aberto de meses anteriores</h2>
            <span className="num" style={{ color: 'var(--critico)', fontWeight: 650 }}>
              {moeda(atrasadosAntes.reduce((s, l) => s + l.parcela.saldo, 0))}
            </span>
          </div>
          <Tabela linhas={atrasadosAntes} mostrarMes />
        </section>
      )}

      <dl className="totais-linha">
        <div>
          <dt>Previsto</dt>
          <dd className="num">{moeda(previsto)}</dd>
        </div>
        <div>
          <dt>Recebido</dt>
          <dd className="num">{moeda(recebido)}</dd>
        </div>
        <div>
          <dt>Falta receber</dt>
          <dd className="num">{moeda(falta)}</dd>
        </div>
      </dl>

      <div className="abas" role="tablist">
        {(
          [
            ['todos', 'Todos'],
            ['atrasado', 'Em atraso'],
            ['aberto', 'A vencer'],
            ['pago', 'Pagos'],
          ] as [Filtro, string][]
        ).map(([f, r]) => (
          <button key={f} type="button" role="tab" aria-selected={filtro === f} onClick={() => filtrar(f)}>
            {r}
            <span className="contagem">{conta[f]}</span>
          </button>
        ))}
      </div>

      {linhas.length === 0 ? (
        <Vazio titulo="Nenhum aluguel neste mês" texto="Os aluguéis aparecem aqui sozinhos a partir dos contratos registrados." icone="aluguel" />
      ) : visiveis.length === 0 ? (
        <p className="mudo">Nada nesta aba.</p>
      ) : (
        <Tabela linhas={visiveis} />
      )}
    </div>
  );
}
