import React, { useEffect, useState } from 'react';
import { BellRing, Check, ChevronRight, X } from 'lucide-react';
import { UserSession } from '../types';
import { api } from '../services/api';
import { showToast } from '../components/Toast';
import { fmtAgo } from '../services/analytics';
import { Avatar } from './Topo';

// ════════════════════════════════════════════════════════════════
// Pedidos de acesso no Início do ADMINISTRADOR (v2)
// ────────────────────────────────────────────────────────────────
// Contas novas só entram depois da aprovação do Matheus. O aviso fica
// no topo do Início, só para o admin e só quando há pedido esperando,
// e escuta o banco em tempo real (o aluno pede e o cartão aparece sem
// recarregar). Dá para aprovar ou recusar aqui ou abrir o painel.
// Substitui components/AccessRequestsBanner.tsx, que na v2 caía embaixo
// do Início, no visual antigo, e aparecia também no Praticar.
// ════════════════════════════════════════════════════════════════

const MOSTRAR = 3;

const PedidosDeAcesso: React.FC<{ onOpenPanel: () => void }> = ({ onOpenPanel }) => {
  const [pedidos, setPedidos] = useState<UserSession[]>([]);
  const [ocupado, setOcupado] = useState<string | null>(null);

  useEffect(() => api.subscribePendingAccess(setPedidos), []);

  if (pedidos.length === 0) return null;

  const decidir = async (u: UserSession, decisao: 'approve' | 'reject') => {
    setOcupado(u.userId);
    try {
      await api.admin_decideAccess(u.userId, decisao);
      showToast(decisao === 'approve' ? `${u.fullName} foi aprovado(a) e já pode entrar.` : `Pedido de ${u.fullName} recusado.`, decisao === 'approve' ? 'success' : 'info');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Não consegui registrar a decisão.', 'error', 7000);
    }
    setOcupado(null);
  };

  return (
    <section className="v2-cartao v2-pedidos" aria-label="Pedidos de acesso">
      <div className="v2-pedidos__topo">
        <span aria-hidden="true" className="v2-pedidos__sino">
          <BellRing size={20} />
          <span className="v2-pedidos__conta">{pedidos.length}</span>
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 className="v2-pedidos__titulo">{pedidos.length === 1 ? '1 pedido de acesso esperando' : `${pedidos.length} pedidos de acesso esperando`}</h2>
          <p className="v2-pedidos__sub">Contas novas só entram depois da sua aprovação.</p>
        </div>
        <button type="button" className="v2-pedidos__painel" onClick={onOpenPanel}>Abrir painel <ChevronRight size={16} /></button>
      </div>

      <ul className="v2-pedidos__lista">
        {pedidos.slice(0, MOSTRAR).map(u => (
          <li key={u.userId} className="v2-pedidos__item">
            <Avatar foto={u.profilePhoto} nome={u.fullName || u.username || '?'} tamanho={40} />
            <div className="v2-pedidos__quem">
              <strong>{u.fullName || u.username}</strong>
              <span>{u.username}, pediu {fmtAgo(u.accessRequestedAt || null)}</span>
              {u.email && <span className="v2-pedidos__email">{u.email}</span>}
            </div>
            <div className="v2-pedidos__botoes">
              <button type="button" className="v2-botao v2-pedidos__aprovar" disabled={ocupado === u.userId} onClick={() => decidir(u, 'approve')}>
                {ocupado === u.userId ? <span className="v2-girando v2-girando--escuro" style={{ width: 16, height: 16 }} /> : <Check size={16} strokeWidth={3} />} Aprovar
              </button>
              <button type="button" className="v2-botao" disabled={ocupado === u.userId} onClick={() => decidir(u, 'reject')} aria-label={`Recusar ${u.fullName || u.username}`}>
                <X size={16} /> Recusar
              </button>
            </div>
          </li>
        ))}
      </ul>
      {pedidos.length > MOSTRAR && (
        <button type="button" className="v2-pedidos__mais" onClick={onOpenPanel}>
          Mais {pedidos.length - MOSTRAR} no painel
        </button>
      )}
    </section>
  );
};

export default PedidosDeAcesso;
