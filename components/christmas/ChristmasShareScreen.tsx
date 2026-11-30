// ============================================================
// Christmas Challenge — card "instagramável" do dia
// ------------------------------------------------------------
// Aparece quando o participante fecha os 3 exercícios do dia (e pelo
// calendário, em qualquer dia concluído). Foi desenhado para PRINT
// de celular: proporção de story (9:16), sem cabeçalho do app, com a
// marca da Freedom, o @ para marcar e o endereço do app — cada print
// postado é divulgação da escola.
// ============================================================
import React, { useEffect, useState } from 'react';
import { ArrowLeft, Instagram, Loader2 } from 'lucide-react';
import { UserSession } from '../../types';
import { christmasApi, XmasStatus, XMAS_INSTAGRAM, xmasDateLabel } from '../../services/christmasApi';
import { ChristmasStyles, Snow, DAILY_PHRASES, XC } from './ChristmasTheme';

interface Props {
  user: UserSession;
  day: number;
  onBack: () => void;
  onOpenStories: () => void;
}

const ChristmasShareScreen: React.FC<Props> = ({ user, day, onBack, onOpenStories }) => {
  const [st, setSt] = useState<XmasStatus | null>(null);
  useEffect(() => { christmasApi.status().then(r => setSt(r.status)).catch(() => setSt(null)); }, []);

  const total = 24;
  const daysDone = st?.daysDone ?? day;
  const phrase = DAILY_PHRASES[(day - 1) % DAILY_PHRASES.length];
  const firstName = user.userName || user.fullName?.split(' ')[0] || '';

  return (
    <div className="fixed inset-0 z-[400] overflow-y-auto" style={{ background: '#05070c' }}>
      <ChristmasStyles />
      <div className="min-h-full flex flex-col items-center justify-start py-3 px-3">
        {/* ── O CARD (área do print) ── */}
        <div className="relative w-full max-w-[420px] overflow-hidden rounded-[2rem] shadow-[0_0_80px_rgba(214,40,57,0.35)]"
          style={{ aspectRatio: '9 / 16', background: `radial-gradient(circle at 50% -10%, ${XC.red} 0%, transparent 55%), radial-gradient(circle at 0% 110%, ${XC.green} 0%, transparent 55%), radial-gradient(circle at 110% 90%, #0d4f33 0%, transparent 45%), linear-gradient(180deg, #3a0a12 0%, ${XC.night} 55%, #071a12 100%)` }}>
          <Snow count={22} />
          {/* luzinhas no topo */}
          <div className="absolute top-0 inset-x-0 flex justify-between px-4 pt-2 text-lg select-none" aria-hidden>
            {['🔴', '🟡', '🟢', '🔴', '🟡', '🟢', '🔴', '🟡'].map((c, i) => <span key={i} className="xmas-twinkle" style={{ animationDelay: `${i * 0.3}s` }}>{c}</span>)}
          </div>

          <div className="relative h-full flex flex-col items-center text-center px-6 pt-12 pb-6">
            <p className="text-[11px] font-black uppercase tracking-[0.35em] text-[#f5c542]">Freedom · Christmas Challenge</p>

            <div className="mt-4 relative">
              <div className="text-[88px] leading-none xmas-float select-none">🎄</div>
              <div className="absolute -right-6 -bottom-1 bg-[#f5c542] text-[#3a0a12] w-14 h-14 rounded-full flex items-center justify-center font-black text-xl rotate-12 border-4 border-white/80 shadow-xl">✓</div>
            </div>

            <h1 className="mt-4 font-black uppercase leading-[0.85] tracking-tighter text-white" style={{ fontSize: 'clamp(44px, 14vw, 62px)' }}>
              Day <span className="text-[#f5c542]">{day}</span>
              <span className="block text-white/90" style={{ fontSize: '0.42em', letterSpacing: '0.05em' }}>of 24 · completed</span>
            </h1>

            <p className="mt-3 text-white/90 font-bold italic text-lg leading-snug">“{phrase}”</p>

            {/* Quem fez */}
            <div className="mt-5 flex items-center gap-3 bg-black/35 border border-white/15 rounded-full pl-1.5 pr-5 py-1.5 backdrop-blur-sm">
              <div className="w-11 h-11 rounded-full overflow-hidden border-2 border-[#f5c542] bg-[#222] flex items-center justify-center text-white font-black">
                {user.profilePhoto ? <img src={user.profilePhoto} alt="" className="w-full h-full object-cover" /> : (firstName[0] || '★').toUpperCase()}
              </div>
              <div className="text-left">
                <p className="text-white font-black leading-tight">{firstName}</p>
                <p className="text-[10px] text-white/70 font-bold uppercase tracking-widest">{xmasDateLabel(day)} · 3/3 exercícios</p>
              </div>
            </div>

            {/* 24 bolinhas = caminho até o Natal */}
            <div className="mt-6 w-full">
              <div className="grid grid-cols-12 gap-1.5">
                {Array.from({ length: total }, (_, i) => {
                  const n = i + 1;
                  const state = st?.days[i]?.state;
                  const filled = state === 'done' || state === 'late' || (!st && n <= day);
                  return <div key={n} className={`aspect-square rounded-full border ${n === day ? 'bg-[#f5c542] border-white scale-125' : filled ? 'bg-[#2fa36a] border-[#2fa36a]' : 'bg-white/10 border-white/20'}`} />;
                })}
              </div>
              <p className="mt-2 text-[11px] text-white/80 font-black uppercase tracking-widest">{daysDone} de 24 dias rumo ao Natal 🎁</p>
            </div>

            <div className="flex-1" />

            {/* Marca */}
            <div className="w-full rounded-2xl bg-white/10 border border-white/15 px-4 py-3 backdrop-blur-sm">
              <p className="text-white text-sm font-bold leading-snug">Pratique inglês comigo até o Natal 🎅</p>
              <p className="text-[#f5c542] text-xs font-black mt-0.5">Concorra a R$ 300 + meses de inglês grátis</p>
            </div>
            <div className="mt-4 flex items-end justify-between w-full">
              <div className="text-left">
                <p className="text-2xl font-black tracking-tighter leading-none"><span className="text-white">FREE</span><span className="text-[#f7931e]">DOM</span></p>
                <p className="text-[10px] text-white/70 font-bold tracking-widest uppercase mt-1">freedom.app.br</p>
              </div>
              <p className="text-white font-black text-sm flex items-center gap-1"><Instagram className="w-4 h-4" /> {XMAS_INSTAGRAM}</p>
            </div>
          </div>
        </div>

        {/* ── Fora do print ── */}
        <div className="w-full max-w-[420px] mt-4 space-y-2">
          <p className="text-center text-xs text-gray-300 leading-relaxed px-2">
            📸 Tire um <b>print desta tela</b> e poste nos stories marcando <b className="text-[#f5c542]">{XMAS_INSTAGRAM}</b>. Depois envie o print do story publicado e ganhe <b>+1 chance</b> no sorteio.
          </p>
          <button onClick={onOpenStories} className="w-full py-4 rounded-2xl font-black uppercase tracking-widest text-xs flex items-center justify-center gap-2 text-white hover:scale-[1.02] transition-transform" style={{ background: 'linear-gradient(90deg, #833ab4, #fd1d1d, #fcb045)' }}>
            <Instagram className="w-4 h-4" /> Já postei: enviar o print
          </button>
          <button onClick={onBack} className="w-full py-3 rounded-2xl bg-white/5 text-gray-300 hover:text-white font-black uppercase tracking-widest text-[11px] flex items-center justify-center gap-2">
            {st ? <ArrowLeft className="w-4 h-4" /> : <Loader2 className="w-4 h-4 animate-spin" />} Voltar ao desafio
          </button>
        </div>
      </div>
    </div>
  );
};

export default ChristmasShareScreen;
