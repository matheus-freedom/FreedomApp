// ============================================================
// Christmas Challenge — aprovação dos prints de stories (admin)
// ------------------------------------------------------------
// • ChristmasStoriesBanner: aviso na tela inicial do admin quando há
//   prints esperando; abre a revisão ali mesmo, sem ir ao painel.
// • StoriesReview: a lista com a imagem e os botões Aprovar/Recusar
//   (usada pelo aviso e pela aba Christmas do painel).
// A contagem é conferida a cada minuto (a coleção é fechada ao
// navegador, então não dá para "escutar" em tempo real).
// ============================================================
import React, { useCallback, useEffect, useState } from 'react';
import { Check, Instagram, Loader2, X, ZoomIn } from 'lucide-react';
import { christmasApi, XmasAdminStory } from '../../services/christmasApi';
import { showToast } from '../Toast';

const StoryImage: React.FC<{ id: string }> = ({ id }) => {
  const [src, setSrc] = useState<string | null>(null);
  const [big, setBig] = useState(false);
  useEffect(() => { let alive = true; christmasApi.adminStoryImage(id).then(r => alive && setSrc(r.image)).catch(() => alive && setSrc('')); return () => { alive = false; }; }, [id]);
  if (src === null) return <div className="w-full aspect-[9/16] max-h-80 rounded-xl bg-white/5 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-gray-500" /></div>;
  if (!src) return <div className="w-full aspect-[9/16] max-h-80 rounded-xl bg-white/5 flex items-center justify-center text-xs text-gray-500">Imagem indisponível</div>;
  return (
    <>
      <button onClick={() => setBig(true)} className="relative group w-full">
        <img src={src} alt="Print do story" className="w-full max-h-80 object-contain rounded-xl bg-black" />
        <span className="absolute bottom-2 right-2 bg-black/70 rounded-lg p-1.5 opacity-80 group-hover:opacity-100"><ZoomIn className="w-4 h-4 text-white" /></span>
      </button>
      {big && (
        <div className="fixed inset-0 z-[900] bg-black/95 flex items-center justify-center p-4" onClick={() => setBig(false)}>
          <img src={src} alt="Print do story" className="max-h-full max-w-full object-contain" />
        </div>
      )}
    </>
  );
};

export const StoriesReview: React.FC<{ onChange?: (pending: number) => void }> = ({ onChange }) => {
  const [list, setList] = useState<XmasAdminStory[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [reason, setReason] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    try { const r = await christmasApi.adminStories('pending'); setList(r.stories); onChange?.(r.stories.length); }
    catch (e) { setList([]); showToast(e instanceof Error ? e.message : 'Erro ao carregar os stories.', 'error'); }
  }, [onChange]);
  useEffect(() => { load(); }, [load]);
  const decide = async (s: XmasAdminStory, approve: boolean) => {
    setBusy(s.id);
    try {
      const r = await christmasApi.adminDecideStory(s.id, approve, reason[s.id]);
      showToast(r.status === 'approved' ? `Story de ${s.name} aprovado (+1 chance).` : `Story de ${s.name} recusado.`, r.status === 'approved' ? 'success' : 'info');
      const next = (list || []).filter(x => x.id !== s.id);
      setList(next); onChange?.(next.length);
    } catch (e) { showToast(e instanceof Error ? e.message : 'Erro ao decidir.', 'error'); }
    setBusy(null);
  };
  if (!list) return <div className="flex justify-center py-10"><Loader2 className="w-8 h-8 animate-spin text-[#f7931e]" /></div>;
  if (!list.length) return <p className="text-gray-400 text-sm text-center py-8">Nenhum print esperando aprovação. 🎉</p>;
  return (
    <div className="grid sm:grid-cols-2 gap-4">
      {list.map(s => (
        <div key={s.id} className="bg-[#222222] rounded-2xl p-4 border border-white/10 space-y-3">
          <div>
            <p className="text-white font-black leading-tight">{s.name || s.username}</p>
            <p className="text-[10px] text-gray-500 font-bold">{s.username} · {s.isGuest ? 'não aluno' : 'aluno'} · {new Date(s.at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</p>
          </div>
          <StoryImage id={s.id} />
          <p className="text-[10px] text-gray-400">Confira se o story marca <b className="text-white">@instafreedom_</b> e mostra o desafio.</p>
          <input value={reason[s.id] || ''} onChange={e => setReason(r => ({ ...r, [s.id]: e.target.value }))} placeholder="Motivo, se for recusar (opcional)"
            className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white" />
          <div className="grid grid-cols-2 gap-2">
            <button disabled={busy === s.id} onClick={() => decide(s, false)} className="py-3 rounded-xl bg-white/5 text-gray-300 hover:bg-red-500/20 hover:text-red-300 font-black text-[11px] uppercase tracking-widest flex items-center justify-center gap-1"><X className="w-4 h-4" /> Recusar</button>
            <button disabled={busy === s.id} onClick={() => decide(s, true)} className="py-3 rounded-xl bg-[#1f7a4d] text-white hover:bg-[#2fa36a] font-black text-[11px] uppercase tracking-widest flex items-center justify-center gap-1">{busy === s.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Aprovar</button>
          </div>
        </div>
      ))}
    </div>
  );
};

const ChristmasStoriesBanner: React.FC = () => {
  const [pending, setPending] = useState(0);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let alive = true;
    const tick = () => christmasApi.adminPending().then(r => alive && setPending(r.pending)).catch(() => {});
    tick();
    const t = setInterval(tick, 60000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  if (!pending && !open) return null;
  return (
    <>
      {pending > 0 && (
        <div className="max-w-6xl mx-auto px-4 md:px-6 pt-4">
          <button onClick={() => setOpen(true)} className="w-full flex items-center gap-4 p-4 rounded-2xl border-2 border-[#f5c542]/50 text-left hover:scale-[1.01] transition-transform" style={{ background: 'linear-gradient(120deg, #8f1424, #0f3d2a)' }}>
            <span className="text-3xl">🎄</span>
            <div className="flex-1">
              <p className="text-white font-black">{pending} {pending === 1 ? 'print de story aguardando' : 'prints de stories aguardando'} aprovação</p>
              <p className="text-white/70 text-xs">Christmas Challenge · cada story aprovado vale +1 chance no sorteio</p>
            </div>
            <span className="px-4 py-2 rounded-xl bg-[#f5c542] text-[#3a0a12] font-black text-[10px] uppercase tracking-widest flex items-center gap-1"><Instagram className="w-4 h-4" /> Revisar</span>
          </button>
        </div>
      )}
      {open && (
        <div className="fixed inset-0 z-[800] bg-black/85 backdrop-blur-md flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <div className="bg-[#2a2a2a] w-full max-w-3xl rounded-[2rem] border border-white/10 p-6 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-white font-black uppercase tracking-tighter text-xl">Stories do Christmas Challenge</h3>
              <button onClick={() => setOpen(false)} className="text-gray-500 hover:text-white"><X className="w-6 h-6" /></button>
            </div>
            <StoriesReview onChange={setPending} />
          </div>
        </div>
      )}
    </>
  );
};

export default ChristmasStoriesBanner;
