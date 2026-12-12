import { useState, type FormEvent } from 'react';
import { Camada } from '../Camada';
import { Campo, CampoDinheiro } from '../ui';
import { useAvisos } from '../Avisos';
import { useDb } from '../../data/store';
import { encerrarContrato, lancarAvulso, renovarContrato } from '../../data/actions';
import { aluguelVigente, fimDoPrazo, pessoa } from '../../data/selectors';
import type { Id } from '../../data/types';
import { addMeses, dataBR, diffDias, hoje, mesChave } from '../../lib/dates';
import { moeda } from '../../lib/format';
import { parseInteiro } from '../../lib/numeros';

const MOTIVOS = ['Fim do prazo', 'Inquilino pediu para sair', 'Proprietário pediu o imóvel', 'Falta de pagamento', 'Venda do imóvel', 'Outro'];

/** Multa por saída antecipada, proporcional ao tempo que falta (art. 4º da Lei 8.245/91). */
export function multaProporcional(aluguel: number, multaAlugueis: number, inicio: string, fim: string, saida: string): number {
  if (saida >= fim) return 0;
  const total = Math.max(1, diffDias(fim, inicio));
  const falta = Math.max(0, diffDias(fim, saida));
  return Math.round((aluguel * multaAlugueis * falta) / total);
}

export function EncerrarForm({ contratoId, aoFechar }: { contratoId: Id; aoFechar: () => void }) {
  const db = useDb();
  const { avisar, erro } = useAvisos();
  const c = db.contratos.find((x) => x.id === contratoId)!;
  const [data, setData] = useState(c.fim < hoje() ? hoje() : c.fim);
  const [motivo, setMotivo] = useState(c.fim <= hoje() ? 'Fim do prazo' : 'Inquilino pediu para sair');
  const aluguel = aluguelVigente(c, mesChave(data));
  const sugerida = motivo === 'Inquilino pediu para sair' ? multaProporcional(aluguel, c.multaRescisoria, c.inicio, c.fim, data) : 0;
  const [multa, setMulta] = useState<number | undefined>(undefined);
  const valorMulta = multa ?? sugerida;
  const inq = pessoa(db, c.inquilinoId);

  function enviar(e: FormEvent) {
    e.preventDefault();
    try {
      encerrarContrato(contratoId, data, motivo);
      if (valorMulta > 0) lancarAvulso(contratoId, mesChave(data), 'Multa por saída antes do prazo', valorMulta);
      avisar(`Contrato encerrado em ${dataBR(data)}`);
      aoFechar();
    } catch (e2) {
      erro(e2);
    }
  }

  return (
    <Camada
      aberta
      aoFechar={aoFechar}
      sobretitulo={inq?.nome}
      titulo="Encerrar contrato"
      rodape={
        <>
          <button type="button" className="btn btn--secundario" onClick={aoFechar}>
            Cancelar
          </button>
          <button type="submit" form="form-encerrar" className="btn btn--perigo">
            Encerrar contrato
          </button>
        </>
      }
    >
      <form id="form-encerrar" onSubmit={enviar}>
        <div className="grade">
          <Campo rotulo="Entrega das chaves" dica={`Prazo do contrato: ${dataBR(c.fim)}`}>
            <input type="date" value={data} min={c.inicio} onChange={(e) => setData(e.target.value || data)} required />
          </Campo>
          <Campo rotulo="Motivo">
            <select value={motivo} onChange={(e) => setMotivo(e.target.value)}>
              {MOTIVOS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </Campo>
        </div>
        {data < c.fim && motivo === 'Inquilino pediu para sair' && (
          <div style={{ marginTop: 16 }}>
            <Campo
              rotulo="Multa por sair antes do prazo"
              dica={`${c.multaRescisoria} aluguéis proporcionais aos ${diffDias(c.fim, data)} dias que faltavam. Lança no último mês; zere se foi dispensada (ex.: transferência de emprego, art. 4º).`}
            >
              <CampoDinheiro valor={valorMulta} aoMudar={(v) => setMulta(v ?? 0)} />
            </Campo>
          </div>
        )}
        <ul className="lista-conferir">
          <li>Faça a vistoria de saída e guarde as fotos na pasta do contrato.</li>
          <li>Confira as contas de água, luz e condomínio até a data da entrega.</li>
          {c.garantia === 'caucao' && <li>Devolva a caução{c.garantiaValor ? ` (${moeda(c.garantiaValor)})` : ''}, corrigida, descontando o que ficar devendo.</li>}
          <li>Os aluguéis até o mês da entrega continuam a cobrar. Cobrança proporcional de dias: use "Cobrar ou descontar".</li>
        </ul>
      </form>
    </Camada>
  );
}

export function RenovarForm({ contratoId, aoFechar }: { contratoId: Id; aoFechar: () => void }) {
  const db = useDb();
  const { avisar, erro } = useAvisos();
  const c = db.contratos.find((x) => x.id === contratoId)!;
  const [meses, setMeses] = useState<number | undefined>(12);
  const novoFim = meses ? fimDoPrazo(c.inicio, c.prazoMeses + meses) : c.fim;

  function enviar(e: FormEvent) {
    e.preventDefault();
    try {
      renovarContrato(contratoId, meses ?? 0);
      avisar(`Contrato renovado até ${dataBR(novoFim)}`);
      aoFechar();
    } catch (e2) {
      erro(e2);
    }
  }

  return (
    <Camada
      aberta
      aoFechar={aoFechar}
      sobretitulo={pessoa(db, c.inquilinoId)?.nome}
      titulo="Renovar contrato"
      rodape={
        <>
          <button type="button" className="btn btn--secundario" onClick={aoFechar}>
            Cancelar
          </button>
          <button type="submit" form="form-renovar" className="btn btn--primario">
            Renovar até {dataBR(novoFim)}
          </button>
        </>
      }
    >
      <form id="form-renovar" onSubmit={enviar}>
        <Campo rotulo="Prorrogar por quantos meses" dica={`Hoje termina em ${dataBR(c.fim)}. Depois, guarde o aditivo assinado na pasta.`}>
          <input inputMode="numeric" value={meses ?? ''} onChange={(e) => setMeses(parseInteiro(e.target.value))} list="prazos-renovar" autoFocus />
          <datalist id="prazos-renovar">
            <option value="12" />
            <option value="24" />
            <option value="30" />
          </datalist>
        </Campo>
        {addMeses(c.inicio, 12) <= novoFim && (
          <p className="nota" style={{ marginTop: 14 }}>
            O reajuste anual continua contando do início do contrato ({dataBR(c.inicio)}).
          </p>
        )}
      </form>
    </Camada>
  );
}
