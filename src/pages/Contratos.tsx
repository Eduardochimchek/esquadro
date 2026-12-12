import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useDb } from '../data/store';
import { aluguelVigente, imovel, pessoa, proximoAniversario, ROTULO_SITUACAO_CONTRATO, situacaoContrato, type SituacaoContrato } from '../data/selectors';
import type { Contrato } from '../data/types';
import { dataBR, diffDias, hoje, mesChave } from '../lib/dates';
import { contem, moeda } from '../lib/format';
import { useAcoes } from '../components/Acoes';
import { Icone } from '../components/Icone';
import { Cabecalho, Carimbo, Vazio } from '../components/ui';

export const NIVEL_SITUACAO: Record<SituacaoContrato, 'critico' | 'atencao' | 'ok' | 'mudo' | 'neutro'> = {
  'a-iniciar': 'neutro',
  vigente: 'ok',
  vencendo: 'atencao',
  'prazo-vencido': 'atencao',
  encerrando: 'atencao',
  encerrado: 'mudo',
};

export function ReguaPrazo({ c, hoje: hj }: { c: Contrato; hoje: string }) {
  const total = Math.max(1, diffDias(c.fim, c.inicio));
  const passou = Math.max(0, Math.min(total, diffDias(hj, c.inicio)));
  const pct = Math.round((passou / total) * 100);
  const sit = situacaoContrato(c, hj);
  return (
    <div className={`regua-prazo${sit === 'vencendo' ? ' regua-prazo--fim' : sit === 'prazo-vencido' ? ' regua-prazo--passou' : ''}`} role="img" aria-label={`${pct}% do prazo cumprido`}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

type Aba = 'ativos' | 'terminando' | 'encerrados';

export function Contratos() {
  const db = useDb();
  const hj = hoje();
  const navegar = useNavigate();
  const { abrir } = useAcoes();
  const [params, setParams] = useSearchParams();
  const aba = (params.get('aba') as Aba) || 'ativos';
  const [busca, setBusca] = useState('');

  const todos = useMemo(
    () =>
      db.contratos
        .map((c) => ({ c, sit: situacaoContrato(c, hj, db.empresa.avisoContratoDias), inq: pessoa(db, c.inquilinoId), im: imovel(db, c.imovelId) }))
        .sort((a, b) => a.c.fim.localeCompare(b.c.fim)),
    [db, hj],
  );
  const grupos: Record<Aba, typeof todos> = {
    ativos: todos.filter((x) => x.sit !== 'encerrado'),
    terminando: todos.filter((x) => x.sit === 'vencendo' || x.sit === 'prazo-vencido' || x.sit === 'encerrando'),
    encerrados: todos.filter((x) => x.sit === 'encerrado').reverse(),
  };
  const lista = grupos[aba].filter((x) => !busca || contem(x.inq?.nome, busca) || contem(x.im?.apelido, busca) || contem(x.im?.endereco.logradouro, busca) || contem(x.c.codigo, busca));

  return (
    <div className="pagina">
      <Cabecalho
        titulo="Contratos"
        sobre="Prazo, reajuste e garantia de cada locação. O sistema avisa antes de terminar."
        acoes={
          <button type="button" className="btn btn--primario" onClick={() => abrir({ tipo: 'contrato' })}>
            <Icone nome="mais" /> Registrar contrato
          </button>
        }
      />
      <div className="barra-filtros">
        <div className="abas" role="tablist">
          {(
            [
              ['ativos', 'Em vigor'],
              ['terminando', 'Terminando'],
              ['encerrados', 'Encerrados'],
            ] as [Aba, string][]
          ).map(([k, r]) => (
            <button key={k} type="button" role="tab" aria-selected={aba === k} onClick={() => setParams(k === 'ativos' ? {} : { aba: k })}>
              {r}
              <span className="contagem">{grupos[k].length}</span>
            </button>
          ))}
        </div>
        <label className="busca">
          <Icone nome="busca" />
          <input className="entrada" type="search" placeholder="Inquilino, rua, código" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar contrato" />
        </label>
      </div>

      {db.contratos.length === 0 ? (
        <Vazio
          titulo="Nenhum contrato ainda"
          texto="Registre o contrato (ou importe a planilha) e o sistema passa a controlar vencimentos, reajustes e o fim do prazo."
          icone="contrato"
          acoes={
            <>
              <button type="button" className="btn btn--primario" onClick={() => abrir({ tipo: 'contrato' })}>
                Registrar contrato
              </button>
              <Link to="/planilha" className="btn btn--secundario">
                Importar planilha
              </Link>
            </>
          }
        />
      ) : lista.length === 0 ? (
        <p className="mudo">Nenhum contrato aqui.</p>
      ) : (
        <ul className="linhas lista-contratos">
          {lista.map(({ c, sit, inq, im }) => {
            const dias = diffDias(c.fim, hj);
            return (
              <li key={c.id}>
                <button type="button" className="linha-contrato" onClick={() => navegar(`/contratos/${c.id}`)}>
                  <span className="linha-contrato__quem">
                    <strong>{inq?.nome ?? 'Sem inquilino'}</strong>
                    <span className="mudo">
                      {im?.apelido}
                      {c.codigo ? `, ${c.codigo}` : ''}
                    </span>
                  </span>
                  <span className="linha-contrato__valor num">
                    {moeda(aluguelVigente(c, mesChave(hj)))}
                    <span className="mudo">todo dia {c.diaVencimento}</span>
                  </span>
                  <span className="linha-contrato__prazo">
                    <span className="num">
                      {dataBR(c.inicio)} a {dataBR(c.fim)}
                    </span>
                    {sit !== 'encerrado' && <ReguaPrazo c={c} hoje={hj} />}
                    <span className="mudo">
                      {sit === 'encerrado'
                        ? `Saiu em ${dataBR(c.encerradoEm)}`
                        : sit === 'prazo-vencido'
                          ? `Venceu há ${-dias} dias`
                          : sit === 'a-iniciar'
                            ? `Começa em ${dataBR(c.inicio)}`
                            : `Faltam ${dias} dias. Reajuste em ${dataBR(proximoAniversario(c, hj))}`}
                    </span>
                  </span>
                  <span className="linha-contrato__sit">
                    <Carimbo nivel={NIVEL_SITUACAO[sit]}>{ROTULO_SITUACAO_CONTRATO[sit]}</Carimbo>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
