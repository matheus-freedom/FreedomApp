import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
// Fontes e estilos vão junto com o app (nada é baixado de fora). O Tailwind
// vem por último, na mesma ordem de quando era carregado pelo CDN.
import './v2/theme.css';
import './tailwind.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);