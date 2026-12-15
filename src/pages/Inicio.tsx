import { useMemo } from 'react';
import { Link } from 'react-router';
import { useDb } from '../data/store';
import { alertas, resumoDoMes, situacaoImovel, type Alerta } from '../data/selectors';
import { dataExtenso, hoje, mesChave, mesLongoTitulo, tempoRelativo } from '../lib/dates';
import { moeda } from '../lib/format';
import { useAcoes } from '../components/Acoes';
import { Icone } from '../components/Icone';
import { QuadroChaves } from '../components/QuadroChaves';
import { Vazio } from '../components/ui';
import { ARQUIVO_MODELO } from '../planilha/modelo';

const GRUPOS: { titulo: string; tipos: Alerta['tipo'][]; limite?: number }[] = [
  { titulo: 'Cobrar', tipos: ['atraso', 'vence-hoje'] },
  { titulo: 'Vencem nos próximos dias', tipos: ['vence-logo'] },
  { titulo: 'Contratos', tipos: ['contrato-fim', 'prazo-vencido', 'reajuste', 'garantia', 'seguro'] },
  { titulo: 'Repassar aos proprietários', tipos: ['repasse'] },
  { titulo: 'Papelada', tipos: ['digitalizar'], limite: 3 },
];

function AcaoDoAlerta({ a }: { a: Alerta }) {
  const { abrir } = useAcoes();
  if (!a.contratoId) return <Link to={a.link} className="btn btn--secundario btn--p">Ver</Link>;
  switch (a.tipo) {
    case 'atraso':
    case 'vence-hoje':
    case 'vence-logo':
      return (
        <>
          <button type="button" className="btn btn--secundario btn--p" onClick={() => abrir({ tipo: 'cobrar', contratoId: a.contratoId!, ref: a.ref! })}>
            <Icone nome="conversa" tam={16} /> {a.tipo === 'vence-logo' ? 'Lembrar' : 'Cobrar'}
          </button>
          <button type="button" className="btn btn--secundario btn--p" onClick={() => abrir({ tipo: 'pagamento', contratoId: a.contratoId!, ref: a.ref! })}>
            Recebi
          </button>
        </>
      );
    case 'reajuste':
      return (
        <button type="button" className="btn btn--secundario btn--p" onClick={() => abrir({ tipo: 'reajuste', contratoId: a.contratoId! })}>
          Calcular reajuste
        </button>
      );
    case 'contrato-fim':
    case 'prazo-vencido':
      return (
        <button type="button" className="btn btn--secundario btn--p" onClick={() => abrir({ tipo: 'renovar', contratoId: a.contratoId! })}>
          Renovar
        </button>
      );
    case 'digitalizar':
      return (
        <button type="button" className="btn btn--secundario btn--p" onClick={() => abrir({ tipo: 'documento', contratoId: a.contratoId!, categoria: 'contrato' })}>
          <Icone nome="camera" tam={16} /> Guardar
        </button>
      );
    default:
      return (
        <Link to={a.link} className="btn btn--secundario btn--p">
          Ver contrato
        </Link>
      );
  }
}

export function Inicio() {
  const db = useDb();
  const hj = hoje();
  const mes = mesChave(hj);
  const resumo = useMemo(() => resumoDoMes(db, mes, hj), [db, mes, hj]);
  const lista = useMemo(() => alertas(db, hj), [db, hj]);
  const movimentos = db.atividades.filter((a) => a.tipo !== 'sistema').slice(0, 6);
  const alugados = db.imoveis.filter((i) => situacaoImovel(db, i, hj) === 'alugado').length;

  if (!db.imoveis.length && !db.contratos.length) return <Comecar />;

  const pctRecebido = resumo.previsto ? Math.min(100, Math.round((resumo.recebido / resumo.previsto) * 100)) : 0;

  return (
    <div className="pagina inicio">
      <header className="inicio__cabeca">
        <h1>{mesLongoTitulo(mes)}</h1>
        <p className="mudo">{dataExtenso(hj)}</p>
      </header>

      <dl className="placar">
        <div>
          <dt>Recebido no mês</dt>
          <dd className="placar__valor">{moeda(resumo.recebido)}</dd>
          <dd className="placar__nota">
            de {moeda(resumo.previsto)}, {resumo.pagos} de {resumo.total} pagos
          </dd>
          <dd className="placar__barra" aria-hidden="true">
            <span style={{ width: `${pctRecebido}%` }} />
          </dd>
        </div>
        <div className={resumo.atrasoValor ? 'placar--critico' : undefined}>
          <dt>Em atraso</dt>
          <dd className="placar__valor">{moeda(resumo.atrasoValor)}</dd>
          <dd className="placar__nota">{resumo.atrasoInquilinos === 0 ? 'Ninguém devendo' : resumo.atrasoInquilinos === 1 ? '1 inquilino' : `${resumo.atrasoInquilinos} inquilinos`}</dd>
        </div>
        <div>
          <dt>{db.empresa.imoveisProprios ? 'Falta receber' : 'A repassar'}</dt>
          <dd className="placar__valor">{moeda(db.empresa.imoveisProprios ? resumo.aReceber : resumo.aRepassar)}</dd>
          <dd className="placar__nota">{db.empresa.imoveisProprios ? <Link to="/alugueis">neste mês</Link> : <Link to="/repasses">aos proprietários</Link>}</dd>
        </div>
        <div>
          <dt>Imóveis alugados</dt>
          <dd className="placar__valor">
            {alugados}
            <span className="placar__de"> de {db.imoveis.length}</span>
          </dd>
          <dd className="placar__nota">{db.imoveis.length - alugados === 0 ? 'Nenhum vago' : `${db.imoveis.length - alugados} com a chave no escritório`}</dd>
        </div>
      </dl>

      <div className="inicio__colunas">
        <section className="afazeres" aria-labelledby="t-afazeres">
          <h2 id="t-afazeres">O que fazer</h2>
          {lista.length === 0 ? (
            <p className="mudo" style={{ marginTop: 10 }}>
              Tudo em dia. Nenhum aluguel atrasado, contrato terminando ou reajuste pendente.
            </p>
          ) : (
            GRUPOS.map((g) => {
              const itens = lista.filter((a) => g.tipos.includes(a.tipo));
              if (!itens.length) return null;
              const mostrar = itens.slice(0, g.limite ?? 8);
              return (
                <div key={g.titulo} className="afazeres__grupo">
                  <h3>
                    {g.titulo} <span className="contagem">{itens.length}</span>
                  </h3>
                  <ul className="linhas">
                    {mostrar.map((a) => (
                      <li key={a.id} className={`afazer afazer--${a.nivel}`}>
                        <div className="afazer__texto">
                          <Link to={a.link}>{a.titulo}</Link>
                          <span>{a.detalhe}</span>
                        </div>
                        <div className="afazer__acoes">
                          <AcaoDoAlerta a={a} />
                        </div>
                      </li>
                    ))}
                  </ul>
                  {itens.length > mostrar.length && (
                    <Link to={g.tipos.includes('atraso') ? '/alugueis?f=atrasado' : '/contratos'} className="afazeres__mais">
                      Mais {itens.length - mostrar.length}
                    </Link>
                  )}
                </div>
              );
            })
          )}
        </section>

        <section aria-labelledby="t-quadro">
          <div className="secao-titulo">
            <h2 id="t-quadro">Quadro de chaves</h2>
            <Link to="/imoveis">Todos os imóveis</Link>
          </div>
          <QuadroChaves db={db} imoveis={db.imoveis} hoje={hj} limite={12} />
          {movimentos.length > 0 && (
            <div className="movimento">
              <h2>Últimas movimentações</h2>
              <ul className="linhas">
                {movimentos.map((a) => (
                  <li key={a.id}>
                    {a.link ? <Link to={a.link}>{a.texto}</Link> : a.texto}
                    <span className="mudo"> {tempoRelativo(a.quando)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function Comecar() {
  const { abrir } = useAcoes();
  const { empresa } = useDb();
  return (
    <div className="pagina comecar">
      <h1>{empresa.nome ? `${empresa.nome}: vamos pôr as chaves no quadro` : 'Vamos pôr as chaves no quadro'}</h1>
      <p className="comecar__lede">O banco está zerado. Dá para começar pela planilha (o jeito mais rápido para muitos imóveis) ou cadastrar direto aqui.</p>
      <ol className="passos">
        <li>
          <h3>Baixe a planilha modelo</h3>
          <p>Uma aba para cada coisa: proprietários, imóveis, inquilinos, fiadores, contratos e pagamentos. Cada informação numa coluna.</p>
          <a className="btn btn--secundario" href={`./${ARQUIVO_MODELO}`} download="Planilha de cadastro - Esquadro.xlsx">
            <Icone nome="baixar" /> Baixar planilha modelo
          </a>
        </li>
        <li>
          <h3>Preencha no Excel</h3>
          <p>Os códigos já vêm numerados e ligam uma aba na outra: o imóvel IMO-001 é do proprietário PRO-001, e assim por diante.</p>
        </li>
        <li>
          <h3>Importe aqui</h3>
          <p>O sistema confere linha por linha antes de gravar e mostra o que precisa corrigir.</p>
          <Link className="btn btn--primario" to="/planilha">
            <Icone nome="planilha" /> Importar planilha
          </Link>
        </li>
      </ol>
      <Vazio
        titulo="Ou cadastre direto"
        texto="Comece pelo imóvel; o contrato liga imóvel, inquilino e fiador."
        acoes={
          <>
            <button type="button" className="btn btn--secundario" onClick={() => abrir({ tipo: 'imovel' })}>
              <Icone nome="imovel" /> Cadastrar imóvel
            </button>
            <button type="button" className="btn btn--secundario" onClick={() => abrir({ tipo: 'contrato' })}>
              <Icone nome="contrato" /> Registrar contrato
            </button>
          </>
        }
      />
    </div>
  );
}
