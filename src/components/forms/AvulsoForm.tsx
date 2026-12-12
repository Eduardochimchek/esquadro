import { useState, type FormEvent } from 'react';
import { Camada } from '../Camada';
import { Campo, CampoDinheiro } from '../ui';
import { useAvisos } from '../Avisos';
import { useDb } from '../../data/store';
import { lancarAvulso } from '../../data/actions';
import { pessoa } from '../../data/selectors';
import type { Id, Mes } from '../../data/types';
import { hoje, mesChave } from '../../lib/dates';

export function AvulsoForm({ contratoId, refMes, aoFechar }: { contratoId: Id; refMes?: Mes; aoFechar: () => void }) {
  const db = useDb();
  const { avisar, erro } = useAvisos();
  const c = db.contratos.find((x) => x.id === contratoId)!;
  const [ref, setRef] = useState(refMes ?? mesChave(hoje()));
  const [tipo, setTipo] = useState<'cobrar' | 'descontar'>('cobrar');
  const [descricao, setDescricao] = useState('');
  const [valor, setValor] = useState<number | undefined>(undefined);

  function enviar(e: FormEvent) {
    e.preventDefault();
    try {
      lancarAvulso(contratoId, ref, descricao, (tipo === 'cobrar' ? 1 : -1) * (valor ?? 0));
      avisar(tipo === 'cobrar' ? 'Cobrança lançada no mês' : 'Desconto lançado no mês');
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
      titulo="Cobrar ou descontar no aluguel"
      rodape={
        <>
          <button type="button" className="btn btn--secundario" onClick={aoFechar}>
            Cancelar
          </button>
          <button type="submit" form="form-avulso" className="btn btn--primario">
            Lançar
          </button>
        </>
      }
    >
      <form id="form-avulso" onSubmit={enviar}>
        <div className="opcoes" style={{ marginBottom: 16 }}>
          <label className="opcao">
            <input type="radio" name="tipo" checked={tipo === 'cobrar'} onChange={() => setTipo('cobrar')} />
            Cobrar a mais
          </label>
          <label className="opcao">
            <input type="radio" name="tipo" checked={tipo === 'descontar'} onChange={() => setTipo('descontar')} />
            Descontar
          </label>
        </div>
        <div className="grade">
          <Campo rotulo="O quê" className="inteiro" dica={tipo === 'cobrar' ? 'Ex.: IPTU parcela 3, taxa de lixo, dias proporcionais' : 'Ex.: conserto do chuveiro pago pelo inquilino'}>
            <input value={descricao} onChange={(e) => setDescricao(e.target.value)} required autoFocus />
          </Campo>
          <Campo rotulo="Valor">
            <CampoDinheiro valor={valor} aoMudar={setValor} obrigatorio />
          </Campo>
          <Campo rotulo="No aluguel do mês">
            <input type="month" value={ref} onChange={(e) => setRef(e.target.value || ref)} />
          </Campo>
        </div>
      </form>
    </Camada>
  );
}
