import React, { useEffect, useState } from 'react';
import { Gamepad2, X } from 'lucide-react';
import { GameInvite, dismissInvite, subscribeInvites } from '../services/gamesRealtime';
import { serverNow } from '../services/gamesApi';

// ════════════════════════════════════════════════════════════════
// Convite para jogar, em TEMPO REAL e em qualquer tela do app.
// Quando um colega toca em "Convidar" no saguão, o servidor grava um
// documento em game_invites endereçado a este aluno; o app está
// "escutando" esses documentos e mostra este cartão na hora.
// ════════════════════════════════════════════════════════════════
interface Props { uid: string; onJoin: (code: string) => void }

const GameInviteBanner: React.FC<Props> = ({ uid, onJoin }) => {
  const [invites, setInvites] = useState<GameInvite[]>([]);
  useEffect(() => subscribeInvites(uid, setInvites), [uid]);
  const live = invites.filter((i) => i.expiresAt > serverNow() && i.code).sort((a, b) => b.createdAt - a.createdAt);
  const inv = live[0];
  // Convites vencidos somem do banco também.
  useEffect(() => { invites.filter((i) => i.expiresAt <= serverNow()).forEach((i) => dismissInvite(i.id)); }, [invites]);
  if (!inv) return null;
  const game = inv.game === 'quiz' ? 'Quiz Party' : 'Draw It!';
  return (
    <div className="fixed left-1/2 -translate-x-1/2 bottom-5 z-[800] w-[min(92vw,440px)]" role="alert">
      <div className="flex items-center gap-3 p-3.5 rounded-[20px]" style={{ background: '#262019', color: '#F5EFE8', boxShadow: '0 12px 32px rgba(0,0,0,.5)', fontFamily: "'Figtree', system-ui, sans-serif" }}>
        <span className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0" style={{ background: inv.game === 'quiz' ? '#5B8DEF' : '#3DB39B', color: '#120E0B' }}><Gamepad2 className="w-6 h-6" /></span>
        <p className="flex-1 text-sm leading-snug"><b>{inv.from.username || inv.from.name}</b> te chamou para jogar <b>{game}</b> ({inv.level})</p>
        <button onClick={() => { dismissInvite(inv.id); onJoin(inv.code!); }} className="px-4 py-2 rounded-full font-extrabold text-sm" style={{ background: '#F7931E', color: '#1B1714' }}>Entrar</button>
        <button onClick={() => dismissInvite(inv.id)} className="p-1.5 rounded-lg" aria-label="Agora não" style={{ color: '#A89D91' }}><X className="w-4 h-4" /></button>
      </div>
    </div>
  );
};

export default GameInviteBanner;
