import { lazy, Suspense } from 'react';
import { HashRouter, Link, Route, Routes } from 'react-router';
import { useDb } from './data/store';
import { ProvedorAvisos } from './components/Avisos';
import { ProvedorAcoes } from './components/Acoes';
import { ErroLimite } from './components/ErroLimite';
import { Vazio } from './components/ui';
import { Shell } from './layout/Shell';
import { Inicio } from './pages/Inicio';
import { Alugueis } from './pages/Alugueis';
import { Contratos } from './pages/Contratos';
import { ContratoDetalhe } from './pages/ContratoDetalhe';
import { Imoveis } from './pages/Imoveis';
import { ImovelDetalhe } from './pages/ImovelDetalhe';
import { Pessoas } from './pages/Pessoas';
import { PessoaDetalhe } from './pages/PessoaDetalhe';
import { Repasses } from './pages/Repasses';
import { Planilha } from './pages/Planilha';
import { Ajustes } from './pages/Ajustes';
import { BoasVindas } from './pages/BoasVindas';
import { Recibo } from './pages/Recibo';
import { Demonstrativo } from './pages/Demonstrativo';
import { Informe } from './pages/Informe';

// login e sincronização só entram no pacote da versão online
const Portao = import.meta.env.MODE === 'online' ? lazy(() => import('./nuvem/Portao')) : null;

function NaoEncontrado() {
  return (
    <Vazio
      titulo="Página não encontrada"
      texto="O endereço não existe ou mudou de lugar."
      acoes={
        <Link to="/" className="btn btn--secundario">
          Voltar para o início
        </Link>
      }
    />
  );
}

function Rotas() {
  const db = useDb();
  if (!db.configurado) return <BoasVindas />;
  return (
    <ProvedorAcoes>
      <Routes>
        <Route path="/recibo/:contratoId/:ref" element={<Recibo />} />
        <Route path="/demonstrativo/:proprietarioId/:mes" element={<Demonstrativo />} />
        <Route path="/informe/:pessoaId/:ano" element={<Informe />} />
        <Route element={<Shell />}>
          <Route index element={<Inicio />} />
          <Route path="alugueis" element={<Alugueis />} />
          <Route path="contratos" element={<Contratos />} />
          <Route path="contratos/:id" element={<ContratoDetalhe />} />
          <Route path="imoveis" element={<Imoveis />} />
          <Route path="imoveis/:id" element={<ImovelDetalhe />} />
          <Route path="pessoas" element={<Pessoas />} />
          <Route path="pessoas/:id" element={<PessoaDetalhe />} />
          <Route path="repasses" element={<Repasses />} />
          <Route path="planilha" element={<Planilha />} />
          <Route path="ajustes" element={<Ajustes />} />
          <Route path="*" element={<NaoEncontrado />} />
        </Route>
      </Routes>
    </ProvedorAcoes>
  );
}

export function App() {
  return (
    <HashRouter>
      <ProvedorAvisos>
        <ErroLimite>
          {Portao ? (
            <Suspense fallback={null}>
              <Portao>
                <Rotas />
              </Portao>
            </Suspense>
          ) : (
            <Rotas />
          )}
        </ErroLimite>
      </ProvedorAvisos>
    </HashRouter>
  );
}
