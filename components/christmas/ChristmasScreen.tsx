// ============================================================
// Christmas Challenge — tela principal
// ------------------------------------------------------------
// Três momentos:
//   1) Quem ainda não entrou: apresentação + regras + escolha de
//      nível e vertente → "Entrar no desafio".
//   2) Inscrito: corações, os 3 exercícios de hoje (e o dia atrasado,
//      se houver), calendário dos 24 dias, troca de nível/vertente.
//   3) Aba "Turbinar": envio do print do story para o sorteio.
// Tudo o que importa (prazo, corações, sorteio) vem do servidor.
// ============================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Loader2, Lock, Check, Clock, Camera, Instagram, Gift, ScrollText, Settings2, X, AlertTriangle, Eye, Sparkles, Trophy, Upload, Wand2 } from 'lucide-react';
import { Level, UserSession } from '../../types';
import {
  christmasApi, compressImage, XmasStatusResponse, XmasTheme, XmasKind, XMAS_THEMES, XMAS_LEVELS, XMAS_KIND_META,
  XMAS_INSTAGRAM, xmasDateLabel, XmasDay,
} from '../../services/christmasApi';
import { ChristmasStyles, Snow, Hearts, XC } from './ChristmasTheme';
import { showToast } from '../Toast';

interface Props {
  user: UserSession;
  onHome: () => void;
  // Abre um exercício (o App cuida de buscar, rascunho e resultado).
  onStartExercise: (day: number, slot: number, kind: XmasKind, preview?: { level: Level; theme: XmasTheme }) => Promise<boolean>;
  onOpenShare: (day: number) => void;
  reloadToken?: number;
  initialTab?: 'challenge' | 'stories';
}

const DAY_MS = 86400000;
const fmtLeft = (ms: number) => {
  if (ms <= 0) return 'agora';
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
  return h > 0 ? `${h}h ${m}min` : `${m}min`;
};

const STATE_STYLE: Record<XmasDay['state'], { bg: string; label: string }> = {
  locked: { bg: 'bg-white/5 text-gray-600 border-white/5', label: 'Ainda não liberado' },
  open: { bg: 'bg-[#f7931e] text-[#222222] border-[#f7931e] shadow-[0_0_20px_rgba(247,147,30,0.45)]', label: 'Hoje' },
  done: { bg: 'bg-[#1f7a4d] text-white border-[#2fa36a]', label: 'Concluído no prazo' },
  late: { bg: 'bg-[#1f7a4d]/60 text-white border-[#f5c542]/60', label: 'Concluído com atraso (−1 ❤️)' },
  grace: { bg: 'bg-[#d62839]/25 text-[#ffb3bb] border-[#d62839] animate-pulse', label: 'Atrasado: faça hoje (−1 ❤️)' },
  missed: { bg: 'bg-[#2a1215] text-[#d62839] border-[#d62839]/40', label: 'Perdido (−2 ❤️)' },
};

// ── Regras (usadas na apresentação e no botão "Regras") ────────
const Rules: React.FC = () => (
  <div className="space-y-3 text-left">
    {[
      { i: '📅', t: '24 dias, 3 exercícios por dia', d: 'De 01/12 a 24/12. Os exercícios do dia ficam liberados das 00:00 às 23:59 (horário de Brasília) e misturam gramática, vocabulário, leitura, áudio e escrita. Não dá para adiantar.' },
      { i: '❤️', t: 'Você tem 2 corações', d: 'Perdeu o prazo de um dia? Perde 1 coração e ganha +24h para fazer aquele dia. Se não fizer nem nas +24h, perde mais 1 coração e o dia fecha.' },
      { i: '💔', t: 'Terceira perda de prazo = fora do sorteio', d: 'Mas você continua podendo fazer os exercícios até o último dia. Quem entra depois de 01/12 também conta os dias que já passaram.' },
      { i: '🎁', t: 'Sorteio para quem concluir', d: '1º lugar: R$ 300,00 + 2 meses de inglês grátis. 2º lugar: 1 mês de inglês grátis. As mensalidades grátis valem para a modalidade Grupo da Freedom.' },
      { i: '🚀', t: 'Turbine suas chances em até 6x', d: `Poste o print do seu exercício nos stories marcando ${XMAS_INSTAGRAM} e envie o print aqui. Cada story aprovado coloca seu nome mais uma vez no sorteio (até 5 stories).` },
      { i: '🔁', t: 'Nível e vertente quando quiser', d: 'Você pode trocar o nível (A1 a C1) e a vertente a qualquer momento. A troca vale para os próximos exercícios.' },
    ].map(r => (
      <div key={r.t} className="flex gap-3 bg-black/25 border border-white/10 rounded-2xl p-4">
        <span className="text-2xl shrink-0">{r.i}</span>
        <div>
          <p className="text-white font-black text-sm">{r.t}</p>
          <p className="text-gray-300 text-xs leading-relaxed mt-0.5">{r.d}</p>
        </div>
      </div>
    ))}
  </div>
);

// ── Escolha de nível + vertente ───────────────────────────────
const Pickers: React.FC<{ level: Level | null; theme: XmasTheme | null; onLevel: (l: Level) => void; onTheme: (t: XmasTheme) => void }> = ({ level, theme, onLevel, onTheme }) => (
  <div className="space-y-5">
    <div>
      <p className="text-[10px] font-black uppercase tracking-[0.2em] text-gray-400 mb-2">1. Seu nível</p>
      <div className="grid grid-cols-5 gap-2">
        {XMAS_LEVELS.map(l => (
          <button key={l.id} onClick={() => onLevel(l.id)}
            className={`py-3 rounded-2xl border-2 font-black transition-all ${level === l.id ? 'bg-[#f7931e] border-[#f7931e] text-[#222222] scale-105' : 'bg-black/30 border-white/10 text-white hover:border-[#f7931e]/60'}`}>
            <span className="block text-lg leading-none">{l.id}</span>
            <span className={`block text-[8px] uppercase tracking-wider mt-1 ${level === l.id ? 'text-[#222222]/80' : 'text-gray-500'}`}>{l.label}</span>
          </button>
        ))}
      </div>
    </div>
    <div>
      <p className="text-[10px] font-black uppercase tracking-[0.2em] text-gray-400 mb-2">2. Sua vertente</p>
      <div className="grid grid-cols-2 gap-2">
        {XMAS_THEMES.map(t => (
          <button key={t.id} onClick={() => onTheme(t.id)}
            className={`p-3 rounded-2xl border-2 text-left transition-all ${theme === t.id ? 'bg-[#1f7a4d] border-[#2fa36a] scale-[1.02]' : 'bg-black/30 border-white/10 hover:border-[#2fa36a]/60'}`}>
            <span className="text-2xl">{t.emoji}</span>
            <p className="text-white font-black text-sm mt-1">{t.label}</p>
            <p className="text-gray-300 text-[10px] leading-snug mt-0.5">{t.text}</p>
          </button>
        ))}
      </div>
    </div>
  </div>
);

const ChristmasScreen: React.FC<Props> = ({ user, onHome, onStartExercise, onOpenShare, reloadToken = 0, initialTab = 'challenge' }) => {
  const [data, setData] = useState<XmasStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'challenge' | 'stories'>(initialTab);
  const [level, setLevel] = useState<Level | null>(null);
  const [theme, setTheme] = useState<XmasTheme | null>(null);
  const [busy, setBusy] = useState(false);
  const [startingKey, setStartingKey] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [clockOffset, setClockOffset] = useState(0);
  const [, setTick] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  // Prévia do admin (qualquer dia, qualquer combinação).
  const [pv, setPv] = useState<{ day: number; level: Level; theme: XmasTheme }>({ day: 1, level: 'A1' as Level, theme: 'general' });

  const load = useCallback(async () => {
    try {
      const r = await christmasApi.status();
      setData(r);
      // Relógio do servidor: o contador usa a hora dele, não a do celular.
      setClockOffset(r.now - Date.now());
      if (r.settings) { setLevel(r.settings.level); setTheme(r.settings.theme); }
      setError(null);
    } catch (e) { setError(e instanceof Error ? e.message : 'Não consegui carregar o desafio.'); }
  }, []);
  useEffect(() => { load(); }, [load, reloadToken]);
  useEffect(() => { const t = setInterval(() => setTick(n => n + 1), 30000); return () => clearInterval(t); }, []);

  const now = Date.now() + clockOffset;
  const st = data?.status;
  const dayStart = (d: number) => (st ? st.startMs + (d - 1) * DAY_MS : 0);

  const join = async () => {
    if (!level || !theme || busy) return;
    setBusy(true);
    try { await christmasApi.join(level, theme); showToast('Você está no Christmas Challenge! 🎄', 'success'); await load(); }
    catch (e) { showToast(e instanceof Error ? e.message : 'Não consegui te inscrever.', 'error'); }
    setBusy(false);
  };
  const saveSettings = async () => {
    if (!level || !theme || busy) return;
    setBusy(true);
    try { await christmasApi.settings(level, theme); showToast('Pronto! Os próximos exercícios já vêm no novo nível/vertente.', 'success'); setShowSettings(false); await load(); }
    catch (e) { showToast(e instanceof Error ? e.message : 'Não consegui salvar.', 'error'); }
    setBusy(false);
  };
  const start = async (day: number, slot: number, kind: XmasKind, preview?: { level: Level; theme: XmasTheme }) => {
    if (startingKey) return;
    setStartingKey(`${day}-${slot}`);
    const ok = await onStartExercise(day, slot, kind, preview);
    if (!ok) setStartingKey(null);
  };
  const onPickStory = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const image = await compressImage(file);
      await christmasApi.submitStory(image);
      showToast('Print enviado! Assim que a Freedom conferir, sua chance extra entra no sorteio. 🚀', 'success', 7000);
      await load();
    } catch (err) { showToast(err instanceof Error ? err.message : 'Não consegui enviar o print.', 'error', 7000); }
    setUploading(false);
  };

  const todayDay = st && st.today >= 1 && st.today <= st.totalDays ? st.days[st.today - 1] : null;
  const graceDay = st?.days.find(d => d.state === 'grace') || null;
  const storiesUsed = (data?.stories || []).filter(s => s.status !== 'rejected').length;

  const shell = (children: React.ReactNode) => (
    <div className="relative max-w-3xl mx-auto pb-28 pt-2 animate-fade-in">
      <ChristmasStyles />
      <button onClick={onHome} className="mb-4 flex items-center gap-2 text-gray-400 hover:text-white text-xs font-black uppercase tracking-widest"><ArrowLeft className="w-4 h-4" /> Início</button>
      {children}
    </div>
  );

  // ── Cabeçalho festivo ───────────────────────────────────────
  const renderHero = (compact?: boolean) => (
    <div className="relative overflow-hidden rounded-[2.5rem] border-2 border-[#f5c542]/40 p-6 md:p-8 shadow-2xl"
      style={{ background: `radial-gradient(circle at 15% 0%, ${XC.red} 0%, transparent 55%), radial-gradient(circle at 100% 100%, ${XC.green} 0%, transparent 60%), linear-gradient(160deg, ${XC.redDark}, ${XC.greenDark})` }}>
      <Snow count={compact ? 12 : 22} />
      <div className="relative flex items-center gap-4">
        <div className="text-5xl md:text-6xl xmas-float select-none">🎄</div>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] font-black uppercase tracking-[0.3em] text-[#f5c542]">Freedom apresenta</p>
          <h1 className="text-3xl md:text-4xl font-black text-white uppercase tracking-tighter leading-none">Christmas <span className="text-[#f5c542]">Challenge</span></h1>
          {!compact && <p className="text-white/80 text-sm font-medium mt-2">24 dias · 3 exercícios por dia · R$ 300 + meses de inglês grátis no sorteio</p>}
        </div>
      </div>
      {compact && st && data?.joined && (
        <div className="relative mt-5 grid grid-cols-3 gap-2">
          <div className="bg-black/30 rounded-2xl p-3 text-center border border-white/10">
            <p className="text-[9px] font-black uppercase tracking-widest text-white/60">Vidas</p>
            <div className="flex justify-center mt-1"><Hearts hearts={st.hearts} max={st.maxHearts} size="text-xl" eliminated={st.eliminated} /></div>
          </div>
          <div className="bg-black/30 rounded-2xl p-3 text-center border border-white/10">
            <p className="text-[9px] font-black uppercase tracking-widest text-white/60">Dias feitos</p>
            <p className="text-2xl font-black text-white">{st.daysDone}<span className="text-white/40 text-base">/{st.totalDays}</span></p>
          </div>
          <div className="bg-black/30 rounded-2xl p-3 text-center border border-white/10">
            <p className="text-[9px] font-black uppercase tracking-widest text-white/60">Chances</p>
            <p className="text-2xl font-black text-[#f5c542]">{st.eliminated ? '—' : `${st.entries}x`}</p>
          </div>
        </div>
      )}
    </div>
  );

  if (error && !data) return shell(
    <div className="bg-[#2a2a2a] rounded-3xl p-8 text-center border border-red-500/30">
      <AlertTriangle className="w-10 h-10 text-red-400 mx-auto mb-3" />
      <p className="text-gray-300 mb-5">{error}</p>
      <button onClick={load} className="px-6 py-3 bg-[#f7931e] text-[#222222] rounded-2xl font-black uppercase text-xs tracking-widest">Tentar de novo</button>
    </div>
  );
  if (!data || !st) return shell(<div className="flex justify-center py-24"><Loader2 className="w-10 h-10 text-[#f7931e] animate-spin" /></div>);

  // ══════════ 1) Ainda não entrou ══════════
  if (!data.joined) {
    const ended = st.today > st.totalDays + 1;
    return shell(
      <div className="space-y-6">
        {renderHero()}
        {st.today < 1 && (
          <div className="flex items-center gap-3 bg-[#f5c542]/10 border border-[#f5c542]/40 rounded-2xl p-4">
            <Clock className="w-5 h-5 text-[#f5c542] shrink-0" />
            <p className="text-sm text-white">O desafio começa em <b className="text-[#f5c542]">{fmtLeft(dayStart(1) - now)}</b> (01/12 à meia-noite). Entre agora e já fique pronto!</p>
          </div>
        )}
        <div className="bg-[#2a2a2a] rounded-[2rem] p-6 border border-white/5">
          <h2 className="text-white font-black uppercase tracking-tighter text-xl mb-4 flex items-center gap-2"><ScrollText className="w-5 h-5 text-[#f5c542]" /> Como funciona</h2>
          <Rules />
        </div>
        {ended ? (
          <div className="bg-[#2a2a2a] rounded-[2rem] p-6 border border-white/5 text-center text-gray-300">O Christmas Challenge 2026 já terminou. Obrigado a todos que participaram! 🎄</div>
        ) : (
          <div className="bg-[#2a2a2a] rounded-[2rem] p-6 border-2 border-[#1f7a4d]/50">
            <h2 className="text-white font-black uppercase tracking-tighter text-xl mb-4">Monte o seu desafio</h2>
            <Pickers level={level} theme={theme} onLevel={setLevel} onTheme={setTheme} />
            <button onClick={join} disabled={!level || !theme || busy}
              className="mt-6 w-full py-5 rounded-2xl font-black uppercase tracking-widest text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-40 disabled:cursor-not-allowed bg-[#d62839] text-white hover:bg-[#b51f2e] hover:scale-[1.02] shadow-xl shadow-[#d62839]/30">
              {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Gift className="w-5 h-5" />} Entrar no desafio
            </button>
            <p className="text-[10px] text-gray-500 text-center mt-3">Não sabe seu nível? Comece pelo A2 — dá para trocar quando quiser.</p>
          </div>
        )}
      </div>
    );
  }

  // ══════════ 2) Inscrito ══════════
  const settingsTheme = XMAS_THEMES.find(t => t.id === data.settings?.theme);
  const renderDayCard = (d: XmasDay, late: boolean) => {
    const deadline = late ? dayStart(d.day + 2) : dayStart(d.day + 1);
    const complete = d.done >= 3;
    return (
      <div className={`rounded-[2rem] p-5 md:p-6 border-2 ${late ? 'bg-[#2a1215] border-[#d62839]/60' : 'bg-[#2a2a2a] border-[#f7931e]/50'}`}>
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <p className={`text-[10px] font-black uppercase tracking-[0.2em] ${late ? 'text-[#ff8b98]' : 'text-[#f7931e]'}`}>{late ? 'Dia atrasado' : 'Desafio de hoje'}</p>
            <h3 className="text-2xl font-black text-white uppercase tracking-tighter">Dia {d.day} <span className="text-gray-500 text-base">· {xmasDateLabel(d.day)}</span></h3>
          </div>
          <div className="text-right">
            <p className="text-[9px] font-black uppercase tracking-widest text-gray-500">{complete ? 'Status' : 'Termina em'}</p>
            <p className={`font-black ${complete ? 'text-[#2fa36a]' : late ? 'text-[#ff8b98]' : 'text-white'}`}>{complete ? 'Concluído ✓' : fmtLeft(deadline - now)}</p>
          </div>
        </div>
        {late && !complete && (
          <p className="text-xs text-[#ffb3bb] mb-4 leading-relaxed">Você perdeu o prazo deste dia (−1 ❤️), mas ainda dá para fazer até <b>23:59 de hoje</b>. Se não fizer, perde mais um coração.</p>
        )}
        <div className="grid gap-2">
          {d.plan.map((kind, slot) => {
            const doneSlot = (d.slotsDone || []).includes(slot);
            const key = `${d.day}-${slot}`;
            return (
              <button key={slot} onClick={() => start(d.day, slot, kind)} disabled={!!startingKey}
                className={`group flex items-center gap-4 p-4 rounded-2xl border-2 text-left transition-all ${doneSlot ? 'bg-[#1f7a4d]/20 border-[#2fa36a]/50' : 'bg-black/30 border-white/10 hover:border-[#f7931e] hover:-translate-y-0.5'} disabled:cursor-wait`}>
                <span className="w-12 h-12 rounded-2xl bg-white/5 flex items-center justify-center text-2xl shrink-0">{XMAS_KIND_META[kind].icon}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-[9px] font-black uppercase tracking-widest text-gray-500">Exercício {slot + 1} de 3</p>
                  <p className="text-white font-black">{XMAS_KIND_META[kind].label}</p>
                </div>
                {startingKey === key ? <Loader2 className="w-6 h-6 text-[#f7931e] animate-spin" />
                  : doneSlot ? <span className="flex items-center gap-1 text-[#2fa36a] font-black text-xs uppercase"><Check className="w-5 h-5" /> Feito</span>
                  : <span className="px-4 py-2 rounded-xl bg-[#f7931e] text-[#222222] font-black text-[10px] uppercase tracking-widest group-hover:scale-105 transition-transform">Fazer</span>}
              </button>
            );
          })}
        </div>
        {complete && (
          <button onClick={() => onOpenShare(d.day)} className="mt-4 w-full py-4 rounded-2xl font-black uppercase tracking-widest text-xs flex items-center justify-center gap-2 bg-gradient-to-r from-[#d62839] to-[#f7931e] text-white hover:scale-[1.02] transition-transform shadow-lg">
            <Sparkles className="w-4 h-4" /> Ver meu card do dia para os stories
          </button>
        )}
      </div>
    );
  };

  return shell(
    <div className="space-y-6">
      {renderHero(true)}

      <div className="flex gap-2 bg-[#2a2a2a] p-1.5 rounded-2xl border border-white/5">
        {[{ id: 'challenge', label: 'Desafio', icon: <Gift className="w-4 h-4" /> }, { id: 'stories', label: `Turbinar (${data.status.stories}/${data.status.maxStories})`, icon: <Instagram className="w-4 h-4" /> }].map(t => (
          <button key={t.id} onClick={() => setTab(t.id as any)}
            className={`flex-1 py-3 rounded-xl font-black uppercase text-[11px] tracking-widest flex items-center justify-center gap-2 transition-all ${tab === t.id ? 'bg-[#f7931e] text-[#222222]' : 'text-gray-400 hover:text-white'}`}>{t.icon}{t.label}</button>
        ))}
      </div>

      {tab === 'challenge' && (<>
        {st.eliminated && (
          <div className="flex gap-3 bg-[#2a1215] border border-[#d62839]/50 rounded-2xl p-4">
            <span className="text-2xl">💔</span>
            <p className="text-sm text-[#ffb3bb] leading-relaxed">Você perdeu o prazo 3 vezes e saiu do sorteio. Mas o desafio continua valendo como treino: siga até o dia 24 e feche o ano praticando!</p>
          </div>
        )}

        {st.today < 1 && (
          <div className="bg-[#2a2a2a] rounded-[2rem] p-6 border-2 border-[#f5c542]/40 text-center">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#f5c542]">Você está inscrito!</p>
            <p className="text-white text-xl font-black mt-1">O dia 1 abre em {fmtLeft(dayStart(1) - now)}</p>
            <p className="text-gray-400 text-sm mt-1">01/12 à meia-noite (horário de Brasília). Ative um lembrete no celular!</p>
          </div>
        )}
        {graceDay && renderDayCard(graceDay, true)}
        {todayDay && renderDayCard(todayDay, false)}
        {st.finished && (
          <div className="bg-[#2a2a2a] rounded-[2rem] p-6 border-2 border-[#f5c542]/50 text-center">
            <Trophy className="w-10 h-10 text-[#f5c542] mx-auto mb-2" />
            <p className="text-white text-xl font-black uppercase tracking-tighter">{st.eligible ? 'Você concluiu o desafio!' : 'O desafio terminou'}</p>
            <p className="text-gray-300 text-sm mt-1">{st.eligible ? `Seu nome está no sorteio ${st.entries}x. Boa sorte! 🍀` : 'Obrigado por praticar com a gente em dezembro!'}</p>
          </div>
        )}

        {/* Nível e vertente */}
        <div className="flex items-center gap-4 bg-[#2a2a2a] rounded-2xl p-4 border border-white/5">
          <span className="text-3xl">{settingsTheme?.emoji}</span>
          <div className="flex-1 min-w-0">
            <p className="text-[9px] font-black uppercase tracking-widest text-gray-500">Seu desafio</p>
            <p className="text-white font-black">{data.settings?.level} · {settingsTheme?.label}</p>
          </div>
          <button onClick={() => setShowSettings(true)} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 text-gray-300 hover:text-white hover:bg-white/10 text-[10px] font-black uppercase tracking-widest"><Settings2 className="w-4 h-4" /> <span className="hidden sm:inline">Trocar</span></button>
          <button onClick={() => setShowRules(true)} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 text-gray-300 hover:text-white hover:bg-white/10 text-[10px] font-black uppercase tracking-widest"><ScrollText className="w-4 h-4" /> <span className="hidden sm:inline">Regras</span></button>
        </div>

        {/* Calendário */}
        <div className="bg-[#2a2a2a] rounded-[2rem] p-5 md:p-6 border border-white/5">
          <h3 className="text-white font-black uppercase tracking-tighter mb-4">Calendário do desafio</h3>
          <div className="grid grid-cols-6 gap-2">
            {st.days.map(d => {
              const s = STATE_STYLE[d.state];
              const canShare = d.state === 'done' || d.state === 'late';
              return (
                <button key={d.day} title={`${xmasDateLabel(d.day)} — ${s.label}`} onClick={() => canShare && onOpenShare(d.day)}
                  className={`relative aspect-square rounded-2xl border-2 flex flex-col items-center justify-center font-black transition-transform ${s.bg} ${canShare ? 'hover:scale-105 cursor-pointer' : 'cursor-default'}`}>
                  <span className="text-lg leading-none">{d.day}</span>
                  <span className="text-[9px] leading-none mt-1">
                    {d.state === 'locked' ? <Lock className="w-3 h-3" /> : d.state === 'done' ? '⭐' : d.state === 'late' ? '✓' : d.state === 'missed' ? '✗' : `${d.done}/3`}
                  </span>
                  {d.day === 24 && <span className="absolute -top-2 -right-1 text-sm">🎁</span>}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-4 text-[10px] text-gray-400 font-bold">
            <span>⭐ no prazo</span><span>✓ com atraso</span><span className="text-[#ff8b98]">✗ perdido</span><span>🔒 ainda não liberado</span>
          </div>
        </div>

        {/* Prévia do admin */}
        {data.isAdmin && (
          <div className="bg-[#1b2433] rounded-[2rem] p-5 border border-sky-400/30">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-sky-300 flex items-center gap-2"><Eye className="w-4 h-4" /> Modo admin — conferir exercícios de qualquer dia</p>
            <p className="text-[11px] text-gray-400 mt-1 mb-3">Abre o exercício sem contar como participação. Se ainda não existir, ele é gerado agora (e fica pronto para todos).</p>
            <div className="flex flex-wrap gap-2 items-center">
              <select value={pv.day} onChange={e => setPv(p => ({ ...p, day: Number(e.target.value) }))} className="bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm">
                {Array.from({ length: 24 }, (_, i) => <option key={i} value={i + 1}>Dia {i + 1}</option>)}
              </select>
              <select value={pv.level} onChange={e => setPv(p => ({ ...p, level: e.target.value as Level }))} className="bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm">
                {XMAS_LEVELS.map(l => <option key={l.id} value={l.id}>{l.id}</option>)}
              </select>
              <select value={pv.theme} onChange={e => setPv(p => ({ ...p, theme: e.target.value as XmasTheme }))} className="bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm">
                {XMAS_THEMES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2 mt-3">
              {st.days[pv.day - 1].plan.map((kind, slot) => (
                <button key={slot} onClick={() => start(pv.day, slot, kind, { level: pv.level, theme: pv.theme })} disabled={!!startingKey}
                  className="py-3 rounded-xl bg-black/40 border border-white/10 hover:border-sky-300 text-xs font-black text-white flex items-center justify-center gap-2">
                  {startingKey === `${pv.day}-${slot}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <span>{XMAS_KIND_META[kind].icon}</span>} {XMAS_KIND_META[kind].label}
                </button>
              ))}
            </div>
          </div>
        )}
      </>)}

      {tab === 'stories' && (
        <div className="space-y-5">
          <div className="relative overflow-hidden rounded-[2rem] p-6 border-2 border-[#f5c542]/40" style={{ background: 'linear-gradient(135deg, #833ab4 0%, #fd1d1d 55%, #fcb045 100%)' }}>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/80">Turbine suas chances</p>
            <h3 className="text-2xl font-black text-white uppercase tracking-tighter leading-tight mt-1">Poste nos stories e entre até 6x no sorteio</h3>
            <ol className="mt-4 space-y-2 text-sm text-white font-medium">
              <li>1. Termine os exercícios do dia e abra o <b>card do dia</b>.</li>
              <li>2. Tire um print e poste nos stories marcando <b>{XMAS_INSTAGRAM}</b>.</li>
              <li>3. Tire um print do <b>seu story publicado</b> (com a marcação aparecendo) e envie aqui.</li>
            </ol>
            <p className="text-xs text-white/80 mt-3">Cada story aprovado = +1 entrada no sorteio (máximo 5). Vale para quem concluir o desafio.</p>
          </div>

          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickStory} />
          <button onClick={() => fileRef.current?.click()} disabled={uploading || storiesUsed >= st.maxStories}
            className="w-full py-5 rounded-2xl font-black uppercase tracking-widest text-sm flex items-center justify-center gap-2 bg-[#f7931e] text-[#222222] hover:scale-[1.02] transition-transform disabled:opacity-40 disabled:scale-100 disabled:cursor-not-allowed">
            {uploading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Upload className="w-5 h-5" />}
            {uploading ? 'Enviando...' : storiesUsed >= st.maxStories ? 'Você já enviou os 5 prints' : 'Enviar print do meu story'}
          </button>

          <div className="bg-[#2a2a2a] rounded-[2rem] p-5 border border-white/5">
            <h4 className="text-white font-black uppercase tracking-tighter mb-3 flex items-center gap-2"><Camera className="w-4 h-4 text-[#f7931e]" /> Meus prints</h4>
            {data.stories.length === 0 ? <p className="text-gray-500 text-sm">Nenhum print enviado ainda.</p> : (
              <div className="space-y-2">
                {data.stories.map(s => (
                  <div key={s.id} className="flex items-center justify-between gap-3 bg-black/30 rounded-xl px-4 py-3">
                    <span className="text-xs text-gray-400">{new Date(s.at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
                    <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded-lg ${s.status === 'approved' ? 'bg-[#1f7a4d] text-white' : s.status === 'rejected' ? 'bg-[#d62839]/20 text-[#ff8b98]' : 'bg-[#f5c542]/15 text-[#f5c542]'}`}>
                      {s.status === 'approved' ? '✓ Aprovado' : s.status === 'rejected' ? 'Recusado' : 'Em análise'}
                    </span>
                    {s.status === 'rejected' && s.reason && <span className="text-[10px] text-gray-500 w-full basis-full">{s.reason}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modais */}
      {showRules && (
        <div className="fixed inset-0 z-[500] bg-black/85 backdrop-blur-md flex items-center justify-center p-4" onClick={() => setShowRules(false)}>
          <div className="bg-[#2a2a2a] w-full max-w-lg rounded-[2rem] border border-white/10 p-6 max-h-[88vh] overflow-y-auto scrollbar-hide animate-pop" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4"><h3 className="text-white font-black uppercase tracking-tighter text-xl">Regras do desafio</h3><button onClick={() => setShowRules(false)} className="text-gray-500 hover:text-white"><X className="w-6 h-6" /></button></div>
            <Rules />
          </div>
        </div>
      )}
      {showSettings && (
        <div className="fixed inset-0 z-[500] bg-black/85 backdrop-blur-md flex items-center justify-center p-4" onClick={() => !busy && setShowSettings(false)}>
          <div className="bg-[#2a2a2a] w-full max-w-lg rounded-[2rem] border border-white/10 p-6 max-h-[88vh] overflow-y-auto scrollbar-hide animate-pop" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4"><h3 className="text-white font-black uppercase tracking-tighter text-xl flex items-center gap-2"><Wand2 className="w-5 h-5 text-[#f7931e]" /> Trocar nível ou vertente</h3><button onClick={() => setShowSettings(false)} className="text-gray-500 hover:text-white"><X className="w-6 h-6" /></button></div>
            <Pickers level={level} theme={theme} onLevel={setLevel} onTheme={setTheme} />
            <p className="text-[11px] text-gray-400 mt-4">Exercícios que você já fez continuam valendo. A troca vale para os próximos que você abrir.</p>
            <button onClick={saveSettings} disabled={busy} className="mt-4 w-full py-4 rounded-2xl bg-[#f7931e] text-[#222222] font-black uppercase tracking-widest text-xs flex items-center justify-center gap-2 disabled:opacity-50">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Salvar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ChristmasScreen;
