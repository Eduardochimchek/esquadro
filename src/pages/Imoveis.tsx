import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useDb } from '../data/store';
import { aluguelVigente, contratoAtualDoImovel, enderecoCurto, pessoa } from '../data/selectors';
import { hoje, mesChave } from '../lib/dates';
import { contem, moeda } from '../lib/format';
import { useAcoes } from '../components/Acoes';
import { Icone } from '../components/Icone';
import { Cabecalho, Carimbo, Vazio } from '../components/ui';
import { estadoDoImovel, QuadroChaves } from '../components/QuadroChaves';
import { Capa } from '../components/Galeria';

type Filtro = 'todos' | 'alugados' | 'vagos';

export function Imoveis() {
  const db = useDb();
  const hj = hoje();
  const { abrir } = useAcoes();
  const [params, setParams] = useSearchParams();
  const vista = params.get('v') === 'quadro' ? 'quadro' : 'lista';
  const filtro = (params.get('f') as Filtro) || 'todos';
  const [busca, setBusca] = useState('');
  const set = (k: string, v: string | null) =>
    setParams((p) => {
      const n = new URLSearchParams(p);
      if (v) n.set(k, v);
      else n.delete(k);
      return n;
    });

  const todos = useMemo(
    () =>
      db.imoveis
        .map((im) => ({ im, e: estadoDoImovel(db, im, hj), c: contratoAtualDoImovel(db, im.id, hj) }))
        .sort((a, b) => a.im.apelido.localeCompare(b.im.apelido)),
    [db, hj],
  );
  const conta = { todos: todos.length, alugados: todos.filter((x) => !x.e.vago).length, vagos: todos.filter((x) => x.e.vago).length };
  const lista = todos
    .filter((x) => (filtro === 'alugados' ? !x.e.vago : filtro === 'vagos' ? x.e.vago : true))
    .filter((x) => !busca || contem(x.im.apelido, busca) || contem(x.im.endereco.logradouro, busca) || contem(x.im.endereco.bairro, busca) || contem(x.im.codigo, busca) || contem(pessoa(db, x.c?.inquilinoId)?.nome, busca));

  return (
    <div className="pagina">
      <Cabecalho
        titulo="Imóveis"
        sobre="Fotos, documentos e quem está em cada um."
        acoes={
          <button type="button" className="btn btn--primario" onClick={() => abrir({ tipo: 'imovel' })}>
            <Icone nome="mais" /> Cadastrar imóvel
          </button>
        }
      />
      {db.imoveis.length === 0 ? (
        <Vazio
          titulo="Nenhum imóvel cadastrado"
          texto="Cadastre um por um ou importe todos de uma vez pela planilha."
          icone="imovel"
          acoes={
            <>
              <button type="button" className="btn btn--primario" onClick={() => abrir({ tipo: 'imovel' })}>
                Cadastrar imóvel
              </button>
              <Link to="/planilha" className="btn btn--secundario">
                Importar planilha
              </Link>
            </>
          }
        />
      ) : (
        <>
          <div className="barra-filtros">
            <div className="abas" role="tablist">
              {(
                [
                  ['todos', 'Todos'],
                  ['alugados', 'Alugados'],
                  ['vagos', 'Vagos'],
                ] as [Filtro, string][]
              ).map(([k, r]) => (
                <button key={k} type="button" role="tab" aria-selected={filtro === k} onClick={() => set('f', k === 'todos' ? null : k)}>
                  {r}
                  <span className="contagem">{conta[k]}</span>
                </button>
              ))}
            </div>
            <div className="barra-filtros__direita">
              <label className="busca">
                <Icone nome="busca" />
                <input className="entrada" type="search" placeholder="Rua, bairro, inquilino" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar imóvel" />
              </label>
              <div className="alternar" role="group" aria-label="Forma de ver">
                <button type="button" aria-pressed={vista === 'lista'} onClick={() => set('v', null)}>
                  Lista
                </button>
                <button type="button" aria-pressed={vista === 'quadro'} onClick={() => set('v', 'quadro')}>
                  Quadro de chaves
                </button>
              </div>
            </div>
          </div>

          {vista === 'quadro' ? (
            <QuadroChaves db={db} imoveis={lista.map((x) => x.im)} hoje={hj} />
          ) : lista.length === 0 ? (
            <p className="mudo">Nenhum imóvel com esse filtro.</p>
          ) : (
            <ul className="linhas lista-imoveis">
              {lista.map(({ im, e, c }) => {
                const inq = pessoa(db, c?.inquilinoId);
                const dono = pessoa(db, im.proprietarioId);
                return (
                  <li key={im.id}>
                    <Link to={`/imoveis/${im.id}`} className="linha-imovel">
                      <Capa imovel={im} className="linha-imovel__capa" />
                      <span className="linha-imovel__texto">
                        <strong>{im.apelido}</strong>
                        <span className="mudo">
                          {enderecoCurto(im.endereco)}
                          {im.endereco.bairro ? `, ${im.endereco.bairro}` : ''}
                        </span>
                        <span className="linha-imovel__info">
                          {[im.tipo, im.quartos ? `${im.quartos} quartos` : '', im.areaM2 ? `${im.areaM2.toLocaleString('pt-BR')} m²` : ''].filter(Boolean).join(', ')}
                          {dono ? ` · dono: ${dono.nome.split(' ')[0]}` : ''}
                        </span>
                      </span>
                      <span className="linha-imovel__quem">
                        {c ? (
                          <>
                            <span>{inq?.nome}</span>
                            <span className="num mudo">{moeda(aluguelVigente(c, mesChave(hj)))}</span>
                          </>
                        ) : (
                          <span className="mudo">{im.aluguelPedido ? `Pede ${moeda(im.aluguelPedido)}` : 'Vago'}</span>
                        )}
                      </span>
                      <span className="linha-imovel__sit">
                        {e.carimbo ? <Carimbo nivel={e.nivel === 'livre' ? 'neutro' : e.nivel === 'mudo' ? 'mudo' : e.nivel}>{e.carimbo}</Carimbo> : <Carimbo nivel="ok">Em dia</Carimbo>}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
