import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/archivo/wdth.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/shell.css';
import './styles/pages.css';
import './styles/print.css';
import { App } from './App';
import { aplicarTema, lerTema } from './lib/tema';
import { pedirArmazenamentoPersistente } from './data/arquivos';

aplicarTema(lerTema());
// pede ao navegador para não apagar os dados (contratos digitalizados) quando faltar espaço
void pedirArmazenamentoPersistente();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
