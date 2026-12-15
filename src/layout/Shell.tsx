import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { Icone, type NomeIcone } from '../components/Icone';
import { useAcoes } from '../components/Acoes';
import { Camada } from '../components/Camada';
import { Menu } from '../components/ui';
import { useDb, ultimoErroPersistencia } from '../data/store';
import { apagarTudo } from '../data/actions';
import { useAvisos } from '../components/Avisos';
import { useConta } from '../nuvem/modo';

const NAV: { para: string; rotulo: string; icone: NomeIcone; celular?: boolean }[] = [
  { para: '/', rotulo: 'Início', icone: 'inicio', celular: true },
  { para: '/alugueis', rotulo: 'Aluguéis', icone: 'aluguel', celular: true },
  { para: '/contratos', rotulo: 'Contratos', icone: 'contrato', celular: true },
  { para: '/imoveis', rotulo: 'Imóveis', icone: 'imovel', celular: true },
  { para: '/pessoas', rotulo: 'Pessoas', icone: 'pessoas' },
  { para: '/repasses', rotulo: 'Repasses', icone: 'repasse' },
  { para: '/planilha', rotulo: 'Planilha', icone: 'planilha' },
];

export function Marca() {
  const { empresa } = useDb();
  return (
    <Link to="/" className="marca" aria-label={`${empresa.nome || 'Esquadro'}: início`}>
      {empresa.logo ? <img src={empresa.logo} alt="" className="marca__logo" /> : <MarcaEsquadro />}
      <span className="marca__nome">{empresa.nome || 'Esquadro'}</span>
    </Link>
  );
}

/** Esquadro desenhado: o "L" de carpinteiro com as marcas de medida. */
export function MarcaEsquadro({ tam = 30 }: { tam?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={tam} height={tam} aria-hidden="true" className="marca__simbolo">
      <rect width="32" height="32" rx="6" fill="var(--veneziana)" />
      <path d="M8 6v18h18v-5H13V6z" fill="var(--manilha)" />
      <path d="M13 10h-2.5 M13 14h-2.5 M13 18h-2.5 M17 24v-2.5 M21 24v-2.5" stroke="var(--veneziana)" strokeWidth="1.4" />
    </svg>
  );
}

export function Shell() {
  const db = useDb();
  const { abrir, confirmar } = useAcoes();
  const { avisar } = useAvisos();
  const { pathname } = useLocation();
  const [mais, setMais] = useState(false);
  useEffect(() => {
    setMais(false);
    window.scrollTo(0, 0);
  }, [pathname]);
  const erroSalvar = ultimoErroPersistencia();
  const conta = useConta();
  // dono que aluga direto não tem a quem repassar
  const nav = db.empresa.imoveisProprios ? NAV.filter((n) => n.para !== '/repasses') : NAV;

  const novo = [
    { rotulo: 'Contrato de locação', icone: 'contrato' as const, acao: () => abrir({ tipo: 'contrato' }) },
    { rotulo: 'Imóvel', icone: 'imovel' as const, acao: () => abrir({ tipo: 'imovel' }) },
    { rotulo: 'Inquilino', icone: 'pessoa' as const, acao: () => abrir({ tipo: 'pessoa', papel: 'inquilino' }) },
    { rotulo: 'Proprietário', icone: 'pessoa' as const, acao: () => abrir({ tipo: 'pessoa', papel: 'proprietario' }) },
    { rotulo: 'Fiador', icone: 'pessoa' as const, acao: () => abrir({ tipo: 'pessoa', papel: 'fiador' }) },
  ];

  async function sairDoExemplo() {
    const ok = await confirmar({
      titulo: 'Apagar os dados de exemplo?',
      texto: 'Some tudo o que está na tela agora (são dados inventados) e o sistema fica zerado para os cadastros de verdade. O nome e a logo do escritório ficam.',
      botao: 'Apagar e começar do zero',
      perigo: true,
    });
    if (!ok) return;
    await apagarTudo(true);
    avisar('Pronto: banco zerado. Comece pela planilha ou pelo primeiro imóvel.');
  }

  return (
    <div className="app">
      <header className="topo">
        <div className="topo__dentro">
          <Marca />
          <nav className="topo__nav" aria-label="Principal">
            {nav.map((n) => (
              <NavLink key={n.para} to={n.para} end={n.para === '/'}>
                {n.rotulo}
              </NavLink>
            ))}
          </nav>
          <div className="topo__acoes">
            <Menu rotulo="Cadastrar" texto="Novo" icone="mais" itens={novo} />
            <NavLink to="/ajustes" className="btn btn--fantasma btn--icone" aria-label="Ajustes" title="Ajustes">
              <Icone nome="ajustes" />
            </NavLink>
          </div>
        </div>
      </header>

      {db.exemplo && (
        <div className="faixa-exemplo">
          <div className="faixa faixa--largura">
            <Icone nome="info" />
            <span style={{ flex: 1 }}>Dados de exemplo, inventados, só para conhecer o sistema.</span>
            <button type="button" className="btn btn--secundario btn--p" onClick={sairDoExemplo}>
              Começar do zero
            </button>
          </div>
        </div>
      )}
      {erroSalvar && (
        <div className="faixa-exemplo">
          <div className="faixa faixa--critico faixa--largura">
            <Icone nome="alerta" /> Não consegui salvar neste navegador ({erroSalvar}). Faça a cópia de segurança em Ajustes agora.
          </div>
        </div>
      )}

      {conta && (conta.estado === 'sem-conexao' || conta.estado === 'recusado') && (
        <div className="faixa-exemplo" role="status">
          <div className="faixa faixa--critico faixa--largura">
            <Icone nome="alerta" />
            <span>
              {conta.estado === 'sem-conexao'
                ? 'Sem conexão: as últimas mudanças ainda não foram salvas. Não feche esta página; assim que a internet voltar, elas vão sozinhas.'
                : `O servidor não aceitou as últimas mudanças. Não feche esta página e avise quem cuida do sistema. (${conta.detalhe ?? 'sem detalhe'})`}
            </span>
          </div>
        </div>
      )}

      <main className="conteudo" id="conteudo">
        <Outlet />
      </main>

      <nav className="barra-celular" aria-label="Principal (celular)">
        {nav.filter((n) => n.celular).map((n) => (
          <NavLink key={n.para} to={n.para} end={n.para === '/'}>
            <Icone nome={n.icone} tam={22} />
            <span>{n.rotulo}</span>
          </NavLink>
        ))}
        <button type="button" onClick={() => setMais(true)} aria-expanded={mais}>
          <Icone nome="menu" tam={22} />
          <span>Mais</span>
        </button>
      </nav>

      <Camada aberta={mais} aoFechar={() => setMais(false)} titulo="Mais">
        <ul className="linhas lista-mais">
          {[...nav.filter((n) => !n.celular), { para: '/ajustes', rotulo: 'Ajustes', icone: 'ajustes' as NomeIcone }].map((n) => (
            <li key={n.para}>
              <Link to={n.para} onClick={() => setMais(false)}>
                <Icone nome={n.icone} /> {n.rotulo}
              </Link>
            </li>
          ))}
        </ul>
      </Camada>
    </div>
  );
}
