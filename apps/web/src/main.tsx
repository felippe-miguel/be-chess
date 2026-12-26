import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { adoptRenamedKeys } from './services/renamedKeys.js';
import './styles/index.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root element not found');
}

// Antes do primeiro render: o App le as preferencias ao montar.
adoptRenamedKeys();

// StrictMode liga double-invoke de efeitos em desenvolvimento, o que
// expoe exatamente a classe de bug que `useEngineOpponent` precisa evitar
// (duas buscas disparadas para a mesma posicao). Ver o comentario em
// `searchingKeyRef` naquele hook.
createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
