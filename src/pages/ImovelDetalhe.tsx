import { Link, useNavigate, useParams } from 'react-router';
import { useDb } from '../data/store';
import { aluguelVigente, contratoAtualDoImovel, contratosDoImovel, enderecoCompleto, pessoa, situacaoContrato, ROTULO_SITUACAO_CONTRATO } from '../data/selectors';
import { dataBR, hoje, mesChave } from '../lib/dates';
import { moeda } from '../lib/format';
import { useAcoes } from '../components/Acoes';
import { useAvisos } from '../components/Avisos';
import { Icone } from '../components/Icone';
import { Cabecalho, Carimbo, Dado, Menu, Vazio } from '../components/ui';
import { Galeria } from '../components/Galeria';
import { Pasta } from '../components/Pasta';
import { estadoDoImovel } from '../components/QuadroChaves';
import { excluirImovel } from '../data/actions';
import { NIVEL_SITUACAO } from './Contratos';

export function ImovelDetalhe() {
  const { id } = useParams();
  const db = useDb();
  const hj = hoje();
  const navegar = useNavigate();
  const { abrir, confirmar } = useAcoes();
  const { avisar, erro } = useAvisos();
  const im = db.imoveis.find((x) => x.id === id);
  if (!im) return <Vazio titulo="Imóvel não encontrado" acoes={<Link to="/imoveis">Voltar para imóveis</Link>} />;

  const dono = pessoa(db, im.proprietarioId);
  const atual = contratoAtualDoImovel(db, im.id, hj);
  const inq = pessoa(db, atual?.inquilinoId);
  const historico = contratosDoImovel(db, im.id).filter((c) => c.id !== atual?.id);
  const e = estadoDoImovel(db, im, hj);
  const docs = db.documentos.filter((d) => d.imovelId === im.id);

  async function excluir() {
    if (!(await confirmar({ titulo: `Excluir ${im!.apelido}?`, texto: 'Sai o cadastro, as fotos e os documentos do imóvel.', botao: 'Excluir', perigo: true }))) return;
    try {
      excluirImovel(im!.id);
      avisar('Imóvel excluído');
      navegar('/imoveis');
    } catch (e2) {
      erro(e2);
    }
  }

  return (
    <div className="pagina">
      <Cabecalho
        voltar={{ para: '/imoveis', rotulo: 'Imóveis' }}
        titulo={im.apelido}
        sobre={
          <>
            {e.carimbo ? <Carimbo nivel={e.nivel === 'livre' ? 'neutro' : e.nivel === 'mudo' ? 'mudo' : e.nivel}>{e.carimbo}</Carimbo> : <Carimbo nivel="ok">Em dia</Carimbo>} {enderecoCompleto(im.endereco)}
          </>
        }
        acoes={
          <>
            {!atual && (
              <button type="button" className="btn btn--primario" onClick={() => abrir({ tipo: 'contrato', imovelId: im.id })}>
                <Icone nome="contrato" /> Registrar contrato
              </button>
            )}
            <button type="button" className="btn btn--secundario" onClick={() => abrir({ tipo: 'imovel', id: im.id })}>
              <Icone nome="editar" /> Alterar
            </button>
            <Menu
              rotulo="Mais ações"
              itens={[
                { rotulo: 'Guardar documento do imóvel', icone: 'enviar', acao: () => abrir({ tipo: 'documento', imovelId: im.id }) },
                !db.contratos.some((c) => c.imovelId === im.id) && { rotulo: 'Excluir imóvel', icone: 'lixeira', acao: excluir, perigo: true },
              ]}
            />
          </>
        }
      />

      <div className="detalhe detalhe--imovel">
        <div className="detalhe__principal">
          <Galeria imovel={im} />

          <section className="ficha" style={{ marginTop: 16 }}>
            <dl className="dados">
              <Dado rotulo="Tipo">
                {im.tipo}, {im.finalidade}
              </Dado>
              <Dado rotulo="Área">{im.areaM2 ? `${im.areaM2.toLocaleString('pt-BR')} m²` : null}</Dado>
              <Dado rotulo="Quartos">{im.quartos}</Dado>
              <Dado rotulo="Banheiros">{im.banheiros}</Dado>
              <Dado rotulo="Vagas">{im.vagas}</Dado>
              <Dado rotulo="Aluguel pedido">{im.aluguelPedido ? moeda(im.aluguelPedido) : null}</Dado>
              <Dado rotulo="Condomínio">{im.condominio ? `${moeda(im.condominio)} por mês` : null}</Dado>
              <Dado rotulo="IPTU">{im.iptuAnual ? `${moeda(im.iptuAnual)} por ano` : null}</Dado>
              <Dado rotulo="Inscrição do IPTU">{im.inscricaoIptu}</Dado>
              <Dado rotulo="Matrícula">{im.matricula}</Dado>
              <Dado rotulo="Código da água">{im.codigoAgua}</Dado>
              <Dado rotulo="Código da luz">{im.codigoLuz}</Dado>
              <Dado rotulo="Código">{im.codigo}</Dado>
            </dl>
            {im.descricao && <p style={{ marginTop: 16, maxWidth: '70ch' }}>{im.descricao}</p>}
            {im.obs && <p className="nota" style={{ marginTop: 12 }}>{im.obs}</p>}
          </section>

          <section className="ficha" aria-labelledby="t-docs-im">
            <div className="ficha__titulo">
              <h2 id="t-docs-im">Documentos do imóvel</h2>
            </div>
            <Pasta documentos={docs} alvo={{ imovelId: im.id }} vazio="Nenhum documento do imóvel" />
          </section>
        </div>

        <aside className="detalhe__lado">
          <section className="ficha">
            <h2 className="lado__titulo">Locação atual</h2>
            {atual ? (
              <>
                <Link to={`/contratos/${atual.id}`} className="lado__nome">
                  {inq?.nome ?? 'Inquilino'}
                </Link>
                <p className="num">
                  {moeda(aluguelVigente(atual, mesChave(hj)))} todo dia {atual.diaVencimento}
                </p>
                <p className="mudo">
                  Contrato até {dataBR(atual.fim)}{' '}
                  <Carimbo nivel={NIVEL_SITUACAO[situacaoContrato(atual, hj)]}>{ROTULO_SITUACAO_CONTRATO[situacaoContrato(atual, hj)]}</Carimbo>
                </p>
              </>
            ) : (
              <>
                <p>{im.indisponivel ?? 'Vago: a chave está no escritório.'}</p>
                <button type="button" className="btn btn--secundario btn--p" style={{ marginTop: 10 }} onClick={() => abrir({ tipo: 'contrato', imovelId: im.id })}>
                  Registrar contrato
                </button>
              </>
            )}
            <h2 className="lado__titulo" style={{ marginTop: 18 }}>
              Proprietário
            </h2>
            {dono ? (
              <Link to={`/pessoas/${dono.id}`}>{dono.nome}</Link>
            ) : (
              <button type="button" className="link" onClick={() => abrir({ tipo: 'imovel', id: im.id })}>
                Informar o proprietário
              </button>
            )}
          </section>
          {historico.length > 0 && (
            <section className="ficha">
              <h2 className="lado__titulo">Locações anteriores</h2>
              <ul className="linhas">
                {historico.map((c) => (
                  <li key={c.id} style={{ padding: '8px 0' }}>
                    <Link to={`/contratos/${c.id}`}>{pessoa(db, c.inquilinoId)?.nome ?? 'Inquilino'}</Link>
                    <span className="sub mudo num">
                      {dataBR(c.inicio)} a {dataBR(c.encerradoEm ?? c.fim)}
                    </span>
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
