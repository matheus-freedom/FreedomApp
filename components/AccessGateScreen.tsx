import ExcluirConta, { contaExcluida } from '../v2/ExcluirConta';
import React, { useEffect, useState } from 'react';
import { Send, MessageCircle } from 'lucide-react';
import { Avatar } from '../v2/Topo';
import { UserSession, AccessStatus } from '../types';
import { api } from '../services/api';
import { christmasApi, CHRISTMAS_ACTIVE } from '../services/christmasApi';
import { showToast } from './Toast';

// ════════════════════════════════════════════════════════════════
// PORTA DE ENTRADA — substitui a antiga tela "Acesso Restrito"
// ────────────────────────────────────────────────────────────────
// Em vez de digitar uma palavra-chave (que qualquer aluno podia
// repassar), a conta NOVA pede acesso e o administrador decide.
//
// Esta tela escuta o próprio documento do aluno em tempo real
// (onSnapshot): no instante em que o admin aprova, ela libera a
// entrada sozinha — o aluno não precisa recarregar nem logar de novo.
// ════════════════════════════════════════════════════════════════

const WHATSAPP_URL = 'https://wa.me/message/JZDOD5MBRXEAO1';

interface Props {
  user: UserSession;
  onApproved: (user: UserSession) => void;
  onLogout: () => void;
}

const AccessGateScreen: React.FC<Props> = ({ user, onApproved, onLogout }) => {
  const [excluindo, setExcluindo] = useState(false);
  const [status, setStatus] = useState<AccessStatus>(user.accessStatus ?? 'new');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const unsubscribe = api.subscribeToUser(user.userId, (fresh) => {
      if (!fresh) return;
      const s = fresh.accessStatus ?? 'approved';
      setStatus(s);
      if (s === 'approved') onApproved(fresh);
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.userId]);

  // Não é aluno: libera na hora só o Christmas Challenge (o servidor
  // confere que a conta ainda não tem decisão do admin). A liberação
  // chega pelo onSnapshot acima, que já chama onApproved.
  const [activating, setActivating] = useState(false);
  const handleGuest = async () => {
    if (activating) return;
    setActivating(true);
    try { await christmasApi.activateGuest(); }
    catch (e) { showToast(e instanceof Error ? e.message : 'Não consegui liberar agora. Tente de novo.', 'error', 7000); setActivating(false); }
  };

  const handleRequest = async () => {
    if (sending) return;
    setSending(true);
    try {
      await api.requestAccess(user.userId);
      setStatus('pending');
    } catch {
      showToast('Não consegui enviar seu pedido. Confira a internet e tente de novo.', 'error', 7000);
    }
    setSending(false);
  };

  const view = {
    new: {
      pose: 'feliz',
      title: `Quase lá, ${user.userName}!`,
      text: 'Sua conta foi criada. O FreedomApp é só para alunos da Freedom, então falta um passo: pedir à escola a liberação do seu acesso.',
    },
    pending: {
      pose: 'torcendo',
      title: 'Pedido enviado!',
      text: 'A equipe da Freedom já recebeu seu pedido. Quando ele for aprovado, esta tela libera a entrada sozinha. Pode deixar aberta ou voltar mais tarde.',
    },
    rejected: {
      pose: 'triste',
      title: 'Pedido não aprovado',
      text: 'Seu pedido de acesso não foi aprovado. Se você é aluno da Freedom e acha que foi engano, fale com a secretaria e peça de novo.',
    },
    blocked: {
      pose: 'ops',
      title: 'Acesso suspenso',
      text: 'Seu acesso está suspenso no momento. Fale com a secretaria da Freedom para resolver.',
    },
    approved: {
      pose: 'vibrando',
      title: 'Acesso liberado!', text: 'Entrando...',
    },
  }[status];

  return (
    <main className="v2 v2-tela" style={{ paddingBottom: 40 }}>
      <div className="v2-porta">
        <img src="/v2/logo-freedom.webp" alt="Freedom" className="v2-porta__logo" />
        <img src={`/fred/fred-${view.pose}.webp`} alt="" className="v2-porta__fred" />
        <h1 className="v2-porta__titulo">{view.title}</h1>
        <p className="v2-porta__texto" aria-live="polite">{view.text}</p>

        {(status === 'new' || status === 'pending') && (
          <ol className="v2-porta__passos" aria-label="Etapas para entrar">
            <li className="v2-feito">Conta criada</li>
            <li className={status === 'pending' ? 'v2-feito' : 'v2-aqui'}>Pedir acesso</li>
            <li className={status === 'pending' ? 'v2-aqui' : ''}>Escola libera</li>
          </ol>
        )}

        <div className="v2-cartao v2-porta__conta">
          <Avatar foto={user.profilePhoto} nome={user.fullName || user.userName || user.username} />
          <div>
            <strong>{user.fullName}</strong>
            <span>{user.username} · {user.email}</span>
          </div>
        </div>

        <div className="v2-porta__acoes">
          {(status === 'new' || status === 'rejected') && (
            <button type="button" onClick={handleRequest} disabled={sending} className="v2-botao v2-botao--principal v2-botao--largo">
              {sending ? <span className="v2-girando v2-girando--escuro" style={{ width: 20, height: 20 }} /> : <Send size={18} />}
              {status === 'rejected' ? 'Pedir de novo' : 'Pedir acesso'}
            </button>
          )}

          {CHRISTMAS_ACTIVE && (status === 'new' || status === 'pending') && (
            <button type="button" onClick={handleGuest} disabled={activating} className="v2-botao v2-botao--largo">
              {activating && <span className="v2-girando" style={{ width: 18, height: 18 }} />}
              Não sou aluno: quero só o Christmas Challenge
            </button>
          )}

          {status === 'pending' && (
            <div className="v2-porta__espera" role="status"><span className="v2-girando" style={{ width: 18, height: 18 }} /> Esperando a aprovação</div>
          )}

          {status !== 'new' && status !== 'approved' && (
            <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="v2-botao v2-botao--largo" style={{ textDecoration: 'none' }}>
              <MessageCircle size={18} color="var(--verde)" /> Falar com a Freedom
            </a>
          )}

          <button type="button" onClick={onLogout} className="v2-link" style={{ alignSelf: 'center', marginTop: 6 }}>Sair da conta</button>
          <button type="button" onClick={() => setExcluindo(true)} className="v2-link" style={{ alignSelf: 'center', fontSize: 13 }}>Excluir minha conta</button>
        </div>
      </div>
      {excluindo && <ExcluirConta onFechar={() => setExcluindo(false)} onExcluida={contaExcluida} />}
    </main>
  );
};

export default AccessGateScreen;
