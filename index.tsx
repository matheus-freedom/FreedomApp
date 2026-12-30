import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { iniciarApp } from './services/nativo';
// Fontes e estilos vão junto com o app (nada é baixado de fora). O Tailwind
// vem por último, na mesma ordem de quando era carregado pelo CDN.
import './v2/theme.css';
import './v2/app.css';
import './tailwind.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

// App das lojas: precisa vir antes de qualquer pedido ao servidor.
void iniciarApp();

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);