import React, { useState } from 'react';
import { AdminNotification } from '../types';

// ════════════════════════════════════════════════════════════════
// MENSAGEM DA ESCOLA PARA O ALUNO (visual da v2)
// ────────────────────────────────────────────────────────────────
// O painel admin sempre teve o botão "Mensagem", mas nada no app
// mostrava a mensagem ao aluno — ela ficava gravada e invisível.
// Este aviso fecha o circuito: mensagem não lida aparece na tela
// (inclusive em tempo real, se o aluno estiver com o app aberto) e
// some quando ele toca em "Entendi". Não fecha tocando fora, para o
// recado não ser perdido sem querer.
// ════════════════════════════════════════════════════════════════

interface Props {
  notification: AdminNotification;
  remaining: number;
  onRead: (id: string) => Promise<void>;
}

const AdminMessageModal: React.FC<Props> = ({ notification, remaining, onRead }) => {
  const [busy, setBusy] = useState(false);
  const data = new Date(notification.date).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });
  return (
    <div className="v2 v2-recado" role="alertdialog" aria-modal="true" aria-labelledby="recado-titulo">
      <div className="v2-recado__caixa">
        <div className="v2-recado__topo">
          <img src="/v2/logo-freedom.webp" alt="" className="v2-recado__logo" />
          <div>
            <h2 id="recado-titulo">Recado da Freedom</h2>
            <span>{data}</span>
          </div>
        </div>
        <p className="v2-recado__texto">{notification.message}</p>
        <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" disabled={busy}
          onClick={async () => { setBusy(true); await onRead(notification.id); setBusy(false); }}>
          {busy ? 'Salvando…' : `Entendi${remaining > 0 ? ` (mais ${remaining})` : ''}`}
        </button>
      </div>
    </div>
  );
};

export default AdminMessageModal;
