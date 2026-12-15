import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useDb } from '../data/store';
import { imovel, parcelasDoContrato, pctTexto, pessoa, repasseDaParcela, type Parcela, type RepasseDaParcela } from '../data/selectors';
import type { Contrato, Id } from '../data/types';
import { dataBR, hoje, mesAbrev } from '../lib/dates';
import { moeda } from '../lib/format';
import { excluirRepasse, registrarRepasses } from '../data/actions';
import { useAvisos } from '../components/Avisos';
import { useAcoes } from '../components/Acoes';
import { Icone } from '../components/Icone';
import { Cabecalho, Campo, Vazio } from '../components/ui';
import { copiarTexto } from '../lib/util';
import { anoDoInforme } from '../data/informe';

interface Pendente {
  chave: string;
  contrato: Contrato;
  parcela: Parcela;
  repasse: RepasseDaParcela;
}

export function Repasses() {
  const db = useDb();
  const hj = hoje();
  const { avisar, erro } = useAvisos();
  const { confirmar } = useAcoes();
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [data, setData] = useState(hj);
  const [todos, setTodos] = useState(false);

  const porDono = useMemo(() => {
    const mapa = new Map<Id, Pendente[]>();
    for (const c of db.contratos) {
      const im = imovel(db, c.imovelId);
      if (!im?.proprietarioId) continue;
      for (const p of parcelasDoContrato(db, c, hj, hj)) {
        if (p.recebido <= 0) continue;
        const r = repasseDaParcela(db, c, p);
        if (r.pendente <= 0) continue;
        const lista = mapa.get(im.proprietarioId) ?? [];
        lista.push({ chave: `${c.id}|${p.ref}`, contrato: c, parcela: p, repasse: r });
        mapa.set(im.proprietarioId, lista);
      }
    }
    return [...mapa.entries()]
      .map(([donoId, itens]) => ({ dono: pessoa(db, donoId), donoId, itens: itens.sort((a, b) => a.parcela.ref.localeCompare(b.parcela.ref)) }))
      .sort((a, b) => (a.dono?.nome ?? '').localeCompare(b.dono?.nome ?? ''));
  }, [db, hj]);

  const historico = useMemo(() => [...db.repasses].sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm.localeCompare(a.criadoEm)).slice(0, 60), [db.repasses]);

  function alternar(chave: string) {
    setMarcados((m) => {
      const n = new Set(m);
      if (n.has(chave)) n.delete(chave);
      else n.add(chave);
      return n;
    });
  }

  function repassar(itens: Pendente[]) {
    try {
      registrarRepasses(
        itens.map((i) => ({ contratoId: i.contrato.id, ref: i.parcela.ref, valor: i.repasse.pendente })),
        data,
      );
      setMarcados((m) => {
        const n = new Set(m);
        itens.forEach((i) => n.delete(i.chave));
        return n;
      });
      avisar(`Repasse de ${moeda(itens.reduce((s, i) => s + i.repasse.pendente, 0))} registrado`);
    } catch (e) {
      erro(e);
    }
  }

  async function desfazer(id: Id) {
    if (!(await confirmar({ titulo: 'Desfazer este repasse?', texto: 'O valor volta a aparecer como pendente para o proprietário.', botao: 'Desfazer' }))) return;
    excluirRepasse(id);
    avisar('Repasse desfeito');
  }

  const totalPendente = porDono.reduce((s, g) => s + g.itens.reduce((t, i) => t + i.repasse.pendente, 0), 0);

  if (db.empresa.imoveisProprios) {
    return (
      <Vazio
        titulo="Aqui não tem repasse"
        texto="O dono dos imóveis aluga direto, então o aluguel já é dele. Se uma imobiliária passar a cuidar dos imóveis, mude em Ajustes."
        acoes={
          <Link to="/ajustes" className="btn btn--secundario">
            Abrir Ajustes
          </Link>
        }
      />
    );
  }

  return (
    <div className="pagina">
      <Cabecalho
        titulo="Repasses"
        sobre={
          totalPendente > 0 ? (
            <>
              <strong className="num">{moeda(totalPendente)}</strong> recebidos dos inquilinos e ainda não passados aos proprietários.
            </>
          ) : (
            'O que entrou dos inquilinos, menos a taxa de administração, vai para o dono do imóvel.'
          )
        }
        acoes={
          <Link className="btn btn--secundario" to={`/informe/proprietarios/${anoDoInforme(hj)}`}>
            <Icone nome="imprimir" /> Informes de rendimentos {anoDoInforme(hj)}
          </Link>
        }
      />

      {porDono.length === 0 ? (
        <Vazio titulo="Nada para repassar" texto="Quando um aluguel for recebido, o valor do proprietário aparece aqui." icone="repasse" />
      ) : (
        <div className="repasses">
          <Campo rotulo="Data do repasse" className="repasses__data">
            <input type="date" value={data} max={hj} onChange={(e) => setData(e.target.value || hj)} />
          </Campo>
          {porDono.map(({ dono, donoId, itens }) => {
            const selecionados = itens.filter((i) => marcados.has(i.chave));
            const total = itens.reduce((s, i) => s + i.repasse.pendente, 0);
            const totalSel = selecionados.reduce((s, i) => s + i.repasse.pendente, 0);
            const contaBanco = dono?.banco;
            const pix = contaBanco?.pix;
            const ultimoMes = itens[itens.length - 1].parcela.ref;
            return (
              <section key={donoId} className="ficha repasse-dono">
                <div className="repasse-dono__topo">
                  <div>
                    <h2 className="repasse-dono__nome">
                      <Link to={`/pessoas/${donoId}`}>{dono?.nome ?? 'Proprietário'}</Link>
                    </h2>
                    <p className="mudo">
                      {contaBanco && (contaBanco.banco || contaBanco.conta)
                        ? [contaBanco.banco, contaBanco.agencia && `ag. ${contaBanco.agencia}`, contaBanco.conta && `conta ${contaBanco.conta}`].filter(Boolean).join(', ')
                        : 'Sem conta para repasse no cadastro'}
                      {pix && (
                        <>
                          {', PIX '}
                          <button
                            type="button"
                            className="link"
                            onClick={async () => {
                              if (await copiarTexto(pix)) avisar('Chave PIX copiada');
                            }}
                          >
                            {pix}
                          </button>
                        </>
                      )}
                    </p>
                  </div>
                  <div className="repasse-dono__total">
                    <span className="mudo">a repassar</span>
                    <strong className="num">{moeda(total)}</strong>
                  </div>
                </div>
                <label className="repasse-todos">
                  <input
                    type="checkbox"
                    checked={selecionados.length === itens.length}
                    onChange={(e) =>
                      setMarcados((m) => {
                        const n = new Set(m);
                        itens.forEach((i) => (e.target.checked ? n.add(i.chave) : n.delete(i.chave)));
                        return n;
                      })
                    }
                  />
                  Marcar todos
                </label>
                <ul className="linhas repasse-itens">
                  {itens.map((i) => {
                    const im = imovel(db, i.contrato.imovelId);
                    return (
                      <li key={i.chave} className={marcados.has(i.chave) ? 'marcada' : undefined}>
                        <input type="checkbox" aria-label={`Repassar ${im?.apelido} de ${mesAbrev(i.parcela.ref)}`} checked={marcados.has(i.chave)} onChange={() => alternar(i.chave)} />
                        <span className="repasse-itens__quem">
                          <Link to={`/contratos/${i.contrato.id}`}>{im?.apelido}</Link>
                          <span className="mudo">
                            {pessoa(db, i.contrato.inquilinoId)?.nome}, <span className="num">{mesAbrev(i.parcela.ref)}</span>
                          </span>
                        </span>
                        <span className="repasse-itens__valor num">
                          <strong>{moeda(i.repasse.pendente)}</strong>
                          <span className="mudo">
                            recebido {moeda(i.repasse.recebido)}
                            {i.repasse.taxa ? `, taxa ${moeda(i.repasse.taxa)} (${pctTexto(i.repasse.taxaPct)})` : ''}
                            {i.repasse.repassado > 0 ? `, já foi ${moeda(i.repasse.repassado)}` : ''}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <div className="repasse-dono__acoes">
                  <Link className="btn btn--fantasma btn--p" to={`/demonstrativo/${donoId}/${ultimoMes}`}>
                    <Icone nome="imprimir" /> Demonstrativo
                  </Link>
                  <Link className="btn btn--fantasma btn--p" to={`/informe/${donoId}/${anoDoInforme(hj)}`}>
                    Informe {anoDoInforme(hj)}
                  </Link>
                  <span className="espaco" />
                  {selecionados.length > 0 && selecionados.length < itens.length && (
                    <button type="button" className="btn btn--secundario" onClick={() => repassar(selecionados)}>
                      Repassar marcados, {moeda(totalSel)}
                    </button>
                  )}
                  <button type="button" className="btn btn--primario" onClick={() => repassar(itens)}>
                    <Icone nome="check" /> Repassar tudo, {moeda(total)}
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {historico.length > 0 && (
        <section className="ficha" style={{ marginTop: 28 }}>
          <h2 className="ficha__titulo">Repasses feitos</h2>
          <ul className="linhas historico-repasses">
            {(todos ? historico : historico.slice(0, 12)).map((r) => {
              const c = db.contratos.find((x) => x.id === r.contratoId);
              const im = imovel(db, c?.imovelId);
              return (
                <li key={r.id}>
                  <span className="num mudo">{dataBR(r.data)}</span>
                  <span className="historico-repasses__quem">
                    {pessoa(db, im?.proprietarioId)?.nome ?? '-'}
                    <span className="mudo">
                      {im?.apelido ?? '-'}, <span className="num">{mesAbrev(r.ref)}</span>
                    </span>
                  </span>
                  <span className="num">{moeda(r.valor)}</span>
                  <button type="button" className="btn btn--fantasma btn--p" onClick={() => desfazer(r.id)}>
                    Desfazer
                  </button>
                </li>
              );
            })}
          </ul>
          {!todos && historico.length > 12 && (
            <button type="button" className="link" style={{ marginTop: 10 }} onClick={() => setTodos(true)}>
              Ver os {historico.length} últimos
            </button>
          )}
        </section>
      )}
    </div>
  );
}
