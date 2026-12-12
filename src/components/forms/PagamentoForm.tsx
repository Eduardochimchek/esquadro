import { useMemo, useState, type FormEvent } from 'react';
import { Camada } from '../Camada';
import { Campo, CampoDinheiro } from '../ui';
import { useAvisos } from '../Avisos';
import { useDb } from '../../data/store';
import { registrarPagamento, excluirPagamento, restaurarPagamento } from '../../data/actions';
import { encargosDeAtraso, encargosDoMes, parcelaDoMes, pessoa, imovel, pctTexto } from '../../data/selectors';
import { FORMAS_PAGAMENTO, type Id, type Mes } from '../../data/types';
import { dataBR, hoje, mesLongoTitulo } from '../../lib/dates';
import { moeda } from '../../lib/format';

export function PagamentoForm({ contratoId, refMes, aoFechar }: { contratoId: Id; refMes: Mes; aoFechar: () => void }) {
  const db = useDb();
  const { avisar, erro } = useAvisos();
  const c = db.contratos.find((x) => x.id === contratoId);
  const hj = hoje();
  const parcela = c ? parcelaDoMes(db, c, refMes, hj) : undefined;
  const [data, setData] = useState(hj);
  const [comAtraso, setComAtraso] = useState(true);
  const atraso = useMemo(() => (c && parcela ? encargosDeAtraso(c, parcela, data) : { dias: 0, multa: 0, juros: 0 }), [c, parcela, data]);
  const multaSug = comAtraso ? atraso.multa : 0;
  const jurosSug = comAtraso ? atraso.juros : 0;
  const [valorDigitado, setValorDigitado] = useState<number | undefined>(undefined);
  const [multa, setMulta] = useState<number | undefined>(undefined);
  const [juros, setJuros] = useState<number | undefined>(undefined);
  const [desconto, setDesconto] = useState<number | undefined>(undefined);
  const [forma, setForma] = useState<string>('PIX');
  const [obs, setObs] = useState('');

  if (!c || !parcela) {
    return (
      <Camada aberta aoFechar={aoFechar} titulo="Pagamento">
        <p>Esse mês não tem aluguel neste contrato.</p>
      </Camada>
    );
  }
  const inq = pessoa(db, c.inquilinoId);
  const im = imovel(db, c.imovelId);
  const m = multa ?? multaSug;
  const j = juros ?? jurosSug;
  const d = desconto ?? 0;
  const sugerido = Math.max(0, parcela.saldo - d) + m + j;
  const valor = valorDigitado ?? sugerido;
  const parcial = valor - m - j + d < parcela.saldo;

  function enviar(e: FormEvent) {
    e.preventDefault();
    try {
      const p = registrarPagamento({ contratoId, ref: refMes, data, valor, multa: m, juros: j, desconto: d, forma, obs });
      aoFechar();
      avisar(parcial ? `Pagamento parcial registrado. Falta ${moeda(parcela!.saldo - (valor - m - j + d))}.` : 'Pagamento registrado', {
        acao: {
          rotulo: 'Desfazer',
          executar: () => {
            const apagado = excluirPagamento(p.id);
            if (apagado) avisar('Pagamento desfeito', { acao: { rotulo: 'Refazer', executar: () => restaurarPagamento(apagado) } });
          },
        },
      });
    } catch (e2) {
      erro(e2);
    }
  }

  return (
    <Camada
      aberta
      aoFechar={aoFechar}
      sobretitulo={`${inq?.nome ?? ''} · ${im?.apelido ?? ''}`}
      titulo={`Aluguel de ${mesLongoTitulo(refMes).toLowerCase()}`}
      rodape={
        <>
          <button type="button" className="btn btn--secundario" onClick={aoFechar}>
            Cancelar
          </button>
          <button type="submit" form="form-pagamento" className="btn btn--primario">
            Registrar {moeda(valor)}
          </button>
        </>
      }
    >
      <form id="form-pagamento" onSubmit={enviar}>
        <table className="conta">
          <tbody>
            <tr>
              <td>Aluguel</td>
              <td className="num">{moeda(parcela.aluguel)}</td>
            </tr>
            {encargosDoMes(c, parcela.ref).map((x) => (
              <tr key={x.id}>
                <td>{x.descricao}</td>
                <td className="num">{moeda(x.valor)}</td>
              </tr>
            ))}
            {parcela.avulsos.map((x) => (
              <tr key={x.id}>
                <td>{x.descricao}</td>
                <td className="num">{moeda(x.valor)}</td>
              </tr>
            ))}
            {parcela.principalPago > 0 && (
              <tr>
                <td>Já pago</td>
                <td className="num">−{moeda(parcela.principalPago + parcela.desconto)}</td>
              </tr>
            )}
            <tr className="conta__total">
              <td>
                Em aberto <span className="mudo">· vence {dataBR(parcela.vencimento)}</span>
              </td>
              <td className="num">{moeda(parcela.saldo)}</td>
            </tr>
          </tbody>
        </table>

        <div className="grade" style={{ marginTop: 18 }}>
          <Campo rotulo="Pago em">
            <input type="date" value={data} max={hj} onChange={(e) => setData(e.target.value || hj)} required />
          </Campo>
          <Campo rotulo="Forma">
            <select value={forma} onChange={(e) => setForma(e.target.value)}>
              {FORMAS_PAGAMENTO.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </Campo>
        </div>

        {atraso.dias > 0 && (
          <div className="atraso">
            <label className="opcao">
              <input type="checkbox" checked={comAtraso} onChange={(e) => setComAtraso(e.target.checked)} />
              Cobrar multa e juros ({atraso.dias} {atraso.dias === 1 ? 'dia' : 'dias'} de atraso)
            </label>
            <p className="mudo" style={{ fontSize: 13 }}>
              Contrato: multa de {pctTexto(c.multaAtraso)} e juros de {pctTexto(c.jurosMes)} ao mês, proporcionais aos dias.
            </p>
            <div className="grade">
              <Campo rotulo="Multa">
                <CampoDinheiro valor={m} aoMudar={(v) => setMulta(v ?? 0)} />
              </Campo>
              <Campo rotulo="Juros">
                <CampoDinheiro valor={j} aoMudar={(v) => setJuros(v ?? 0)} />
              </Campo>
            </div>
          </div>
        )}

        <div className="grade" style={{ marginTop: 14 }}>
          <Campo rotulo="Desconto" dica="Abatimento combinado">
            <CampoDinheiro valor={desconto} aoMudar={setDesconto} />
          </Campo>
          <Campo rotulo="Valor recebido" dica={parcial ? 'Menor que o devido: fica como pago em parte' : 'Tudo o que entrou'}>
            <CampoDinheiro valor={valor} aoMudar={setValorDigitado} obrigatorio />
          </Campo>
          <Campo rotulo="Observação" className="inteiro">
            <input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: comprovante no WhatsApp" />
          </Campo>
        </div>
      </form>
    </Camada>
  );
}
