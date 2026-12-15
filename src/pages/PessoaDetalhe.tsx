import { Link, useNavigate, useParams } from 'react-router';
import { useDb } from '../data/store';
import { aluguelVigente, contratoAtualDoImovel, enderecoCompleto, imovel, parcelasEmAtraso, pctTexto, pessoa, situacaoContrato, ROTULO_SITUACAO_CONTRATO } from '../data/selectors';
import type { Papel } from '../data/types';
import { dataBR, hoje, mesChave } from '../lib/dates';
import { moeda } from '../lib/format';
import { mascaraDocumento } from '../lib/br';
import { linkWhatsApp } from '../lib/cobranca';
import { useAcoes } from '../components/Acoes';
import { useAvisos } from '../components/Avisos';
import { Icone } from '../components/Icone';
import { Cabecalho, Carimbo, Dado, Menu, Vazio } from '../components/ui';
import { Pasta } from '../components/Pasta';
import { excluirPessoa } from '../data/actions';
import { NIVEL_SITUACAO } from './Contratos';
import { anoDoInforme } from '../data/informe';

const ROTULO: Record<Papel, string> = { proprietario: 'Proprietário', inquilino: 'Inquilino', fiador: 'Fiador' };

export function PessoaDetalhe() {
  const { id } = useParams();
  const db = useDb();
  const hj = hoje();
  const navegar = useNavigate();
  const { abrir, confirmar } = useAcoes();
  const { avisar, erro } = useAvisos();
  const p = pessoa(db, id);
  if (!p) return <Vazio titulo="Cadastro não encontrado" acoes={<Link to="/pessoas">Voltar para pessoas</Link>} />;

  const contratosInq = db.contratos.filter((c) => c.inquilinoId === p.id).sort((a, b) => b.inicio.localeCompare(a.inicio));
  const contratosFiador = db.contratos.filter((c) => c.fiadorIds.includes(p.id));
  const imoveisDono = db.imoveis.filter((i) => i.proprietarioId === p.id);
  const idsContratos = new Set(contratosInq.map((c) => c.id));
  const docs = db.documentos.filter((d) => d.pessoaId === p.id || (d.contratoId && idsContratos.has(d.contratoId)));
  const atrasos = parcelasEmAtraso(db, hj).filter((l) => l.contrato.inquilinoId === p.id);
  const zap = p.whatsapp || p.telefone;

  async function excluir() {
    if (!(await confirmar({ titulo: `Excluir ${p!.nome}?`, texto: 'Sai o cadastro e os documentos da pasta pessoal. Quem aparece em contrato não pode ser excluído (é histórico).', botao: 'Excluir', perigo: true }))) return;
    try {
      excluirPessoa(p!.id);
      avisar('Cadastro excluído');
      navegar('/pessoas');
    } catch (e) {
      erro(e);
    }
  }

  return (
    <div className="pagina">
      <Cabecalho
        voltar={{ para: `/pessoas${p.papeis[0] && p.papeis[0] !== 'inquilino' ? `?p=${p.papeis[0]}` : ''}`, rotulo: 'Pessoas' }}
        titulo={p.nome}
        sobre={
          <>
            {p.papeis.map((x) => (
              <Carimbo key={x} nivel="neutro">
                {ROTULO[x]}
              </Carimbo>
            ))}{' '}
            {p.documento && <span className="num">{mascaraDocumento(p.documento)}</span>}
          </>
        }
        acoes={
          <>
            {zap && (
              <a className="btn btn--secundario" href={linkWhatsApp(`Olá, ${p.nome.split(' ')[0]}!`, zap)} target="_blank" rel="noopener noreferrer">
                <Icone nome="conversa" /> WhatsApp
              </a>
            )}
            <button type="button" className="btn btn--secundario" onClick={() => abrir({ tipo: 'pessoa', id: p.id })}>
              <Icone nome="editar" /> Alterar
            </button>
            <Menu
              rotulo="Mais ações"
              itens={[
                { rotulo: 'Guardar documento na pasta', icone: 'enviar', acao: () => abrir({ tipo: 'documento', pessoaId: p.id, categoria: 'identidade' }) },
                p.papeis.includes('inquilino') && { rotulo: 'Novo contrato com esta pessoa', icone: 'contrato', acao: () => abrir({ tipo: 'contrato', inquilinoId: p.id }) },
                p.papeis.includes('proprietario') && { rotulo: 'Cadastrar imóvel dela', icone: 'imovel', acao: () => abrir({ tipo: 'imovel', proprietarioId: p.id }) },
                p.papeis.includes('proprietario') && {
                  rotulo: `Informe de rendimentos ${anoDoInforme(hj)}`,
                  icone: 'imprimir',
                  acao: () => navegar(`/informe/${p.id}/${anoDoInforme(hj)}`),
                },
                p.papeis.includes('inquilino') && {
                  rotulo: `Informe de aluguéis pagos ${anoDoInforme(hj)}`,
                  icone: 'imprimir',
                  acao: () => navegar(`/informe/${p.id}/${anoDoInforme(hj)}?como=inquilino`),
                },
                { rotulo: 'Excluir cadastro', icone: 'lixeira', acao: excluir, perigo: true },
              ]}
            />
          </>
        }
      />

      {atrasos.length > 0 && (
        <div className="faixa faixa--critico" style={{ marginBottom: 18 }}>
          <Icone nome="alerta" />
          <span style={{ flex: 1 }}>
            {atrasos.length === 1 ? '1 aluguel em atraso' : `${atrasos.length} aluguéis em atraso`}, {moeda(atrasos.reduce((s, l) => s + l.parcela.saldo, 0))} sem multa e juros.
          </span>
          <button type="button" className="btn btn--secundario btn--p" onClick={() => abrir({ tipo: 'cobrar', contratoId: atrasos[0].contrato.id, ref: atrasos[0].parcela.ref })}>
            Cobrar
          </button>
        </div>
      )}

      <div className="detalhe">
        <div className="detalhe__principal">
          <section className="ficha pasta-pessoa" aria-labelledby="t-pasta">
            <div className="ficha__titulo">
              <h2 id="t-pasta">
                <Icone nome="pasta" /> Pasta de {p.nome.split(' ')[0]}
              </h2>
              <span className="mudo">{docs.length === 1 ? '1 documento' : `${docs.length} documentos`}</span>
            </div>
            <Pasta
              documentos={docs}
              alvo={{ pessoaId: p.id }}
              vazio="A pasta está vazia"
              rotuloOrigem={(d) => (d.contratoId ? `contrato de ${imovel(db, db.contratos.find((c) => c.id === d.contratoId)?.imovelId)?.apelido ?? 'locação'}` : undefined)}
            />
          </section>

          {contratosInq.length > 0 && (
            <section className="ficha">
              <h2 className="ficha__titulo">Contratos como inquilino</h2>
              <ul className="linhas">
                {contratosInq.map((c) => {
                  const sit = situacaoContrato(c, hj);
                  return (
                    <li key={c.id} className="linha-simples">
                      <Link to={`/contratos/${c.id}`}>{imovel(db, c.imovelId)?.apelido ?? 'Imóvel'}</Link>
                      <span className="num mudo">
                        {dataBR(c.inicio)} a {dataBR(c.encerradoEm ?? c.fim)}, {moeda(aluguelVigente(c, mesChave(hj)))}
                      </span>
                      <Carimbo nivel={NIVEL_SITUACAO[sit]}>{ROTULO_SITUACAO_CONTRATO[sit]}</Carimbo>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {contratosFiador.length > 0 && (
            <section className="ficha">
              <h2 className="ficha__titulo">Fiador de</h2>
              <ul className="linhas">
                {contratosFiador.map((c) => (
                  <li key={c.id} className="linha-simples">
                    <Link to={`/contratos/${c.id}`}>{pessoa(db, c.inquilinoId)?.nome}</Link>
                    <span className="mudo">{imovel(db, c.imovelId)?.apelido}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {imoveisDono.length > 0 && (
            <section className="ficha">
              <h2 className="ficha__titulo">Imóveis</h2>
              <ul className="linhas">
                {imoveisDono.map((i) => {
                  const c = contratoAtualDoImovel(db, i.id, hj);
                  return (
                    <li key={i.id} className="linha-simples">
                      <Link to={`/imoveis/${i.id}`}>{i.apelido}</Link>
                      <span className="mudo">{c ? `${pessoa(db, c.inquilinoId)?.nome}, ${moeda(aluguelVigente(c, mesChave(hj)))}` : 'Vago'}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>

        <aside className="detalhe__lado">
          <section className="ficha">
            <dl className="dados dados--coluna">
              <Dado rotulo="Telefone">{p.telefone}</Dado>
              <Dado rotulo="WhatsApp">{p.whatsapp}</Dado>
              <Dado rotulo="E-mail">{p.email}</Dado>
              <Dado rotulo="Endereço">{enderecoCompleto(p.endereco)}</Dado>
              <Dado rotulo="RG">{p.rg ? `${p.rg}${p.orgaoEmissor ? ` ${p.orgaoEmissor}` : ''}` : null}</Dado>
              <Dado rotulo="Nascimento">{p.nascimento ? dataBR(p.nascimento) : null}</Dado>
              <Dado rotulo="Estado civil">{p.estadoCivil}</Dado>
              <Dado rotulo="Profissão">{p.profissao}</Dado>
              <Dado rotulo="Representante">{p.representante}</Dado>
              <Dado rotulo="Renda">{p.renda ? moeda(p.renda) : null}</Dado>
              <Dado rotulo="Trabalha em">{p.empregador}</Dado>
              <Dado rotulo="Cônjuge">{p.conjugeNome ? `${p.conjugeNome}${p.conjugeCpf ? `, CPF ${mascaraDocumento(p.conjugeCpf)}` : ''}` : null}</Dado>
              <Dado rotulo="Emergência">{p.emergenciaNome ? `${p.emergenciaNome}${p.emergenciaTelefone ? `, ${p.emergenciaTelefone}` : ''}` : null}</Dado>
              <Dado rotulo="Imóvel em garantia">{p.imovelGarantia}</Dado>
              <Dado rotulo={db.empresa.imoveisProprios ? 'Conta' : 'Repasse'}>{p.banco && (p.banco.banco || p.banco.pix) ? [p.banco.banco, p.banco.agencia && `ag. ${p.banco.agencia}`, p.banco.conta && `conta ${p.banco.conta}`, p.banco.pix && `PIX ${p.banco.pix}`].filter(Boolean).join(', ') : null}</Dado>
              <Dado rotulo="Taxa de administração">{p.taxaAdministracao != null && !db.empresa.imoveisProprios ? pctTexto(p.taxaAdministracao) : null}</Dado>
              <Dado rotulo="Código">{p.codigo}</Dado>
            </dl>
            {p.obs && <p className="nota" style={{ marginTop: 14 }}>{p.obs}</p>}
          </section>
        </aside>
      </div>
    </div>
  );
}
