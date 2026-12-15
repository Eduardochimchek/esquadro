import { useEffect, useMemo } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { useDb } from '../data/store';
import {
  aluguelVigente,
  enderecoCompleto,
  imovel,
  parcelasDoContrato,
  pctTexto,
  pessoa,
  proximoAniversario,
  reajusteDaVez,
  ROTULO_SITUACAO_CONTRATO,
  situacaoContrato,
  taxaDoContrato,
  repasseDaParcela,
  encargosVigentes,
} from '../data/selectors';
import { addMeses, dataBR, diffDias, fimMes, hoje, mesChave, mesLongo, mesAbrev } from '../lib/dates';
import { moeda } from '../lib/format';
import { documentoProtegido } from '../lib/br';
import { useAcoes } from '../components/Acoes';
import { useAvisos } from '../components/Avisos';
import { Icone } from '../components/Icone';
import { Cabecalho, Carimbo, CarimboStatus, Dado, Menu, Vazio } from '../components/ui';
import { Pasta } from '../components/Pasta';
import { NIVEL_SITUACAO, ReguaPrazo } from './Contratos';
import { desfazerEncerramento, excluirAvulso, excluirContrato, excluirPagamento, excluirReajuste, restaurarPagamento } from '../data/actions';
import { linkWhatsApp, mensagemFimContrato } from '../lib/cobranca';

const GARANTIA: Record<string, string> = {
  fiador: 'Fiador',
  caucao: 'Caução',
  'seguro-fianca': 'Seguro fiança',
  titulo: 'Título de capitalização',
  'fianca-bancaria': 'Fiança bancária',
  nenhuma: 'Sem garantia',
};

export function ContratoDetalhe() {
  const { id } = useParams();
  const db = useDb();
  const hj = hoje();
  const navegar = useNavigate();
  const { hash } = useLocation();
  const { abrir, confirmar } = useAcoes();
  const { avisar, erro } = useAvisos();
  const c = db.contratos.find((x) => x.id === id);
  const parcelas = useMemo(() => (c ? parcelasDoContrato(db, c, fimMes(addMeses(hj, 1)), hj).reverse() : []), [db, c, hj]);

  useEffect(() => {
    if (hash === '#documentos') document.getElementById('documentos')?.scrollIntoView({ behavior: 'smooth' });
  }, [hash]);

  if (!c) return <Vazio titulo="Contrato não encontrado" acoes={<Link to="/contratos">Voltar para contratos</Link>} />;

  const inq = pessoa(db, c.inquilinoId);
  const im = imovel(db, c.imovelId);
  const dono = pessoa(db, im?.proprietarioId);
  const sit = situacaoContrato(c, hj, db.empresa.avisoContratoDias);
  const aberta = [...parcelas].reverse().find((p) => p.status !== 'pago');
  const rj = reajusteDaVez(c, hj);
  const devendo = parcelas.filter((p) => p.status === 'atrasado');
  const docs = db.documentos.filter((d) => d.contratoId === c.id);
  const encerrado = sit === 'encerrado';
  const atual = aluguelVigente(c, mesChave(hj));

  async function excluir() {
    const ok = await confirmar({ titulo: 'Excluir este contrato?', texto: 'Use só para contrato cadastrado por engano. Contrato que terminou deve ser encerrado (fica no histórico).', botao: 'Excluir', perigo: true });
    if (!ok) return;
    try {
      excluirContrato(c!.id);
      avisar('Contrato excluído');
      navegar('/contratos');
    } catch (e) {
      erro(e);
    }
  }

  return (
    <div className="pagina">
      <Cabecalho
        voltar={{ para: '/contratos', rotulo: 'Contratos' }}
        titulo={inq?.nome ?? 'Contrato'}
        sobre={
          <>
            <Carimbo nivel={NIVEL_SITUACAO[sit]}>{ROTULO_SITUACAO_CONTRATO[sit]}</Carimbo>{' '}
            {im && <Link to={`/imoveis/${im.id}`}>{im.apelido}</Link>}
            {c.codigo && <span className="mudo">{c.codigo}</span>}
          </>
        }
        acoes={
          <>
            {aberta && !encerrado && (
              <button type="button" className="btn btn--primario" onClick={() => abrir({ tipo: 'pagamento', contratoId: c.id, ref: aberta.ref })}>
                <Icone nome="dinheiro" /> Recebi {mesAbrev(aberta.ref)}
              </button>
            )}
            {aberta && (
              <button type="button" className="btn btn--secundario" onClick={() => abrir({ tipo: 'cobrar', contratoId: c.id, ref: aberta.ref })}>
                <Icone nome="conversa" /> Mensagem
              </button>
            )}
            <Menu
              rotulo="Mais ações"
              itens={[
                { rotulo: 'Alterar dados do contrato', icone: 'editar', acao: () => abrir({ tipo: 'contrato', id: c.id }) },
                !encerrado && { rotulo: 'Reajustar aluguel', icone: 'sobe', acao: () => abrir({ tipo: 'reajuste', contratoId: c.id }) },
                !encerrado && { rotulo: 'Renovar (prorrogar prazo)', icone: 'calendario', acao: () => abrir({ tipo: 'renovar', contratoId: c.id }) },
                { rotulo: 'Cobrar ou descontar no aluguel', icone: 'dinheiro', acao: () => abrir({ tipo: 'avulso', contratoId: c.id }) },
                { rotulo: 'Guardar documento', icone: 'enviar', acao: () => abrir({ tipo: 'documento', contratoId: c.id }) },
                !c.encerradoEm && { rotulo: 'Encerrar contrato', icone: 'porta', acao: () => abrir({ tipo: 'encerrar', contratoId: c.id }) },
                !!c.encerradoEm && {
                  rotulo: 'Desfazer encerramento',
                  icone: 'desfazer',
                  acao: () => {
                    try {
                      desfazerEncerramento(c.id);
                      avisar('Contrato voltou a valer');
                    } catch (e) {
                      erro(e);
                    }
                  },
                },
                !db.pagamentos.some((p) => p.contratoId === c.id) && { rotulo: 'Excluir (cadastrado por engano)', icone: 'lixeira', acao: excluir, perigo: true },
              ]}
            />
          </>
        }
      />

      {devendo.length > 0 && (
        <div className="faixa faixa--critico" style={{ marginBottom: 18 }}>
          <Icone nome="alerta" />
          <span>
            {devendo.length === 1 ? '1 aluguel em atraso' : `${devendo.length} aluguéis em atraso`}: {moeda(devendo.reduce((s, p) => s + p.saldo, 0))} sem multa e juros.
          </span>
        </div>
      )}

      <div className="detalhe">
        <div className="detalhe__principal">
          <section className="ficha">
            <div className="resumo-contrato">
              <div>
                <span className="mudo">Aluguel</span>
                <strong className="grande num">{moeda(atual)}</strong>
                <span className="mudo">todo dia {c.diaVencimento}</span>
              </div>
              <div className="resumo-contrato__prazo">
                <span className="mudo">
                  {c.prazoMeses} meses, de {dataBR(c.inicio)} a {dataBR(c.fim)}
                </span>
                <ReguaPrazo c={c} hoje={hj} />
                <span>
                  {encerrado
                    ? `Encerrado em ${dataBR(c.encerradoEm)}${c.motivoEncerramento ? ` (${c.motivoEncerramento.toLowerCase()})` : ''}`
                    : c.encerradoEm
                      ? `Entrega das chaves marcada para ${dataBR(c.encerradoEm)}`
                      : c.fim < hj
                        ? `Prazo venceu há ${diffDias(hj, c.fim)} dias: segue por prazo indeterminado`
                        : `Faltam ${diffDias(c.fim, hj)} dias para terminar`}
                </span>
                {(sit === 'vencendo' || sit === 'prazo-vencido') && inq && (
                  <a
                    className="link"
                    href={linkWhatsApp(mensagemFimContrato({ escritorio: db.empresa.nome, nome: inq.nome.split(' ')[0], imovel: im?.apelido ?? '', fim: c.fim }), inq.whatsapp || inq.telefone)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Perguntar ao inquilino se vai renovar
                  </a>
                )}
              </div>
            </div>
            <dl className="dados" style={{ marginTop: 18 }}>
              <Dado rotulo="Reajuste">
                {c.indice === 'Sem reajuste' ? 'Sem reajuste' : `${c.indice}, anual. Próximo: ${dataBR(rj && !rj.feito ? rj.aniversario : proximoAniversario(c, hj))}`}
                {rj && !rj.feito && (
                  <>
                    {' '}
                    <button type="button" className="link" onClick={() => abrir({ tipo: 'reajuste', contratoId: c.id })}>
                      calcular agora
                    </button>
                  </>
                )}
              </Dado>
              <Dado rotulo="Garantia">
                {GARANTIA[c.garantia]}
                {c.garantiaValor ? `, ${moeda(c.garantiaValor)}` : ''}
                {c.garantiaDetalhe ? ` (${c.garantiaDetalhe})` : ''}
                {c.garantiaVence ? `, vale até ${dataBR(c.garantiaVence)}` : ''}
              </Dado>
              <Dado rotulo="Seguro incêndio">{c.seguroIncendioVence ? `Vale até ${dataBR(c.seguroIncendioVence)}` : 'Não informado'}</Dado>
              <Dado rotulo="Multa e juros por atraso">
                {pctTexto(c.multaAtraso)} + {pctTexto(c.jurosMes)} ao mês
              </Dado>
              <Dado rotulo="Saída antes do prazo">{c.multaRescisoria} aluguéis, proporcional</Dado>
              {!db.empresa.imoveisProprios && <Dado rotulo="Taxa de administração">{pctTexto(taxaDoContrato(db, c))}</Dado>}
              {encargosVigentes(c).length > 0 && (
                <Dado rotulo="Cobrado junto">
                  {encargosVigentes(c)
                    .map((e) => `${e.descricao} ${moeda(e.valor)}${e.aPartirDe && e.aPartirDe > mesChave(hj) ? ` (a partir de ${mesLongo(e.aPartirDe)})` : ''}`)
                    .join(', ')}
                </Dado>
              )}
              <Dado rotulo="Finalidade">{c.finalidade === 'residencial' ? 'Residencial' : c.finalidade === 'comercial' ? 'Comercial' : 'Temporada'}</Dado>
            </dl>
            {c.obs && <p className="nota" style={{ marginTop: 16 }}>{c.obs}</p>}
          </section>

          <section className="ficha" aria-labelledby="t-parcelas">
            <div className="ficha__titulo">
              <h2 id="t-parcelas">Aluguéis</h2>
              <button type="button" className="btn btn--fantasma btn--p" onClick={() => abrir({ tipo: 'avulso', contratoId: c.id })}>
                <Icone nome="mais" tam={16} /> Cobrar ou descontar
              </button>
            </div>
            {parcelas.length === 0 ? (
              <p className="mudo">O primeiro aluguel vence em {dataBR(c.primeiroVencimento)}.</p>
            ) : (
              <div className="tabela-rolagem">
                <table className="tabela tabela--parcelas">
                  <thead>
                    <tr>
                      <th>Mês</th>
                      <th>Vence</th>
                      <th className="dir">Valor</th>
                      <th className="dir">Recebido</th>
                      <th>Situação</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {parcelas.map((p) => {
                      const rep = p.recebido > 0 ? repasseDaParcela(db, c, p) : null;
                      return (
                        <tr key={p.ref}>
                          <td>
                            {mesLongo(p.ref)}
                            {p.avulsos.map((a) => (
                              <span key={a.id} className="sub">
                                {a.descricao}: {moeda(a.valor)}{' '}
                                <button
                                  type="button"
                                  className="link"
                                  onClick={async () => {
                                    if (await confirmar({ titulo: 'Tirar este lançamento?', texto: `${a.descricao}, ${moeda(a.valor)}, no aluguel de ${mesLongo(p.ref)}.`, botao: 'Tirar', perigo: true })) excluirAvulso(a.id);
                                  }}
                                >
                                  tirar
                                </button>
                              </span>
                            ))}
                          </td>
                          <td className="num">{dataBR(p.vencimento)}</td>
                          <td className="dir num">{moeda(p.devido)}</td>
                          <td className="dir num">
                            {p.recebido ? moeda(p.recebido) : '-'}
                            {p.pagamentos.map((pg) => (
                              <span key={pg.id} className="sub">
                                {dataBR(pg.data)}, {pg.forma}
                                {pg.multa + pg.juros > 0 ? `, multa e juros ${moeda(pg.multa + pg.juros)}` : ''}{' '}
                                <button
                                  type="button"
                                  className="link"
                                  onClick={async () => {
                                    if (!(await confirmar({ titulo: 'Desfazer este pagamento?', texto: `${moeda(pg.valor)} recebido em ${dataBR(pg.data)}. O aluguel volta a ficar em aberto.`, botao: 'Desfazer', perigo: true }))) return;
                                    const ap = excluirPagamento(pg.id);
                                    if (ap) avisar('Pagamento desfeito', { acao: { rotulo: 'Refazer', executar: () => restaurarPagamento(ap) } });
                                  }}
                                >
                                  desfazer
                                </button>
                              </span>
                            ))}
                            {rep && rep.repassado > 0 && <span className="sub">repassado {moeda(rep.repassado)}</span>}
                          </td>
                          <td>
                            <CarimboStatus status={p.status} dias={p.diasAtraso} />
                            {p.aposPrazo && !encerrado && <span className="sub">após o prazo</span>}
                          </td>
                          <td>
                            <div className="acoes-linha">
                              {p.status !== 'pago' && (
                                <button type="button" className="btn btn--secundario btn--p" onClick={() => abrir({ tipo: 'pagamento', contratoId: c.id, ref: p.ref })}>
                                  Recebi
                                </button>
                              )}
                              {p.recebido > 0 && (
                                <Link to={`/recibo/${c.id}/${p.ref}`} className="btn btn--fantasma btn--p">
                                  Recibo
                                </Link>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {c.emDiaAte && (
              <p className="nota" style={{ marginTop: 12 }}>
                Aluguéis até {mesLongo(c.emDiaAte)}: acertados antes do Esquadro (não entram como atraso nem repasse).{' '}
                <button type="button" className="link" onClick={() => abrir({ tipo: 'contrato', id: c.id })}>
                  Mudar
                </button>
              </p>
            )}
          </section>

          <section className="ficha" id="documentos" aria-labelledby="t-docs">
            <div className="ficha__titulo">
              <h2 id="t-docs">Pasta do contrato</h2>
              {!docs.some((d) => d.categoria === 'contrato') && <Carimbo nivel="atencao">Falta o contrato assinado</Carimbo>}
            </div>
            <Pasta documentos={docs} alvo={{ contratoId: c.id, pessoaId: undefined }} vazio="Nenhum documento deste contrato" />
          </section>
        </div>

        <aside className="detalhe__lado">
          <section className="ficha">
            <h2 className="lado__titulo">Inquilino</h2>
            {inq ? (
              <>
                <Link to={`/pessoas/${inq.id}`} className="lado__nome">
                  {inq.nome}
                </Link>
                <p className="mudo">{inq.documento ? documentoProtegido(inq.documento) : 'Sem CPF/CNPJ'}</p>
                {(inq.whatsapp || inq.telefone) && <p>{inq.whatsapp || inq.telefone}</p>}
                {inq.email && <p>{inq.email}</p>}
              </>
            ) : (
              <p className="mudo">Sem cadastro</p>
            )}
            {c.fiadorIds.length > 0 && (
              <>
                <h2 className="lado__titulo" style={{ marginTop: 18 }}>
                  {c.fiadorIds.length === 1 ? 'Fiador' : 'Fiadores'}
                </h2>
                {c.fiadorIds.map((fid) => {
                  const f = pessoa(db, fid);
                  return f ? (
                    <p key={fid}>
                      <Link to={`/pessoas/${f.id}`}>{f.nome}</Link>
                      {f.telefone && <span className="mudo">, {f.telefone}</span>}
                    </p>
                  ) : null;
                })}
              </>
            )}
            <h2 className="lado__titulo" style={{ marginTop: 18 }}>
              Imóvel
            </h2>
            {im ? (
              <>
                <Link to={`/imoveis/${im.id}`} className="lado__nome">
                  {im.apelido}
                </Link>
                <p className="mudo">{enderecoCompleto(im.endereco)}</p>
              </>
            ) : null}
            {dono && (
              <>
                <h2 className="lado__titulo" style={{ marginTop: 18 }}>
                  Proprietário
                </h2>
                <Link to={`/pessoas/${dono.id}`}>{dono.nome}</Link>
              </>
            )}
          </section>
          {c.reajustes.length > 0 && (
            <section className="ficha">
              <h2 className="lado__titulo">Reajustes</h2>
              <ul className="linhas">
                {[...c.reajustes].reverse().map((r) => (
                  <li key={r.id} className="reajuste-item">
                    <span>
                      <strong className="num">{moeda(r.valorNovo)}</strong> desde {mesLongo(r.aPartirDe)}
                      <span className="sub mudo">
                        {r.indice}, {r.percentual >= 0 ? '+' : ''}
                        {pctTexto(r.percentual)} sobre {moeda(r.valorAnterior)}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="btn btn--fantasma btn--icone btn--p"
                      aria-label="Tirar este reajuste"
                      onClick={async () => {
                        if (await confirmar({ titulo: 'Tirar este reajuste?', texto: `O aluguel volta a ${moeda(r.valorAnterior)} a partir de ${mesLongo(r.aPartirDe)}.`, botao: 'Tirar', perigo: true })) excluirReajuste(c.id, r.id);
                      }}
                    >
                      <Icone nome="lixeira" tam={16} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
