import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { CATEGORIES, CAT_META, DuelCategory, LEAGUES, WheelSlot } from '../../duelConfig';
import FreedomIcon from '../../v2/FreedomIcon';

// ════════════════════════════════════════════════════════════════
// Peças visuais do Duelo da Roleta e da Liga (visual da v2).
// Cores e formas seguem a prancha Duelo-Roleta (aprovada em 28/12).
// ════════════════════════════════════════════════════════════════

// Cor do círculo do avatar sem foto: sai do nome, então a mesma pessoa
// tem sempre a mesma cor (como na prancha: Você azul, Pedro tijolo).
const CORES_AVATAR = ['#3D5A80', '#B4573C', '#2F7F6E', '#7A5AA6', '#A0662B', '#B5455A', '#4E6E3A'];
const corDoNome = (nome: string) => {
  let h = 0;
  for (const ch of nome) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CORES_AVATAR[h % CORES_AVATAR.length];
};

export const PlayerAvatar: React.FC<{ photo?: string | null; name: string; size?: number; ring?: string; vez?: boolean }> = ({ photo, name, size = 44, ring, vez }) => {
  const limpo = (name || '?').replace('@', '');
  return (
    <span
      className={`v2-duelo__avatar${vez || ring ? ' v2-duelo__avatar--vez' : ''}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42), background: corDoNome(limpo) }}
      aria-hidden="true"
    >
      {limpo.charAt(0).toUpperCase()}
      {photo && <img src={photo} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
    </span>
  );
};

// Círculo da categoria com o ícone voxel dela (listas, barras, histórico).
export const CatDot: React.FC<{ cat: WheelSlot; size?: number; dim?: boolean }> = ({ cat, size = 28, dim }) => (
  <span
    className="v2-duelo__coroa"
    style={{ width: size, height: size, background: dim ? 'var(--superficie-2)' : `${CAT_META[cat].color}33`, opacity: dim ? 0.5 : 1 }}
    title={CAT_META[cat].label}
  >
    <FreedomIcon nome={CAT_META[cat].icone} tamanho={Math.round(size * 0.72)} />
  </span>
);

// Uma vaga de coroa: cheia (cor da categoria + coroa) ou tracejada.
const P_COROA = 'M3 18h18l-1.6-9.5-4.6 4.2L12 5.5l-2.8 7.2-4.6-4.2z';
export const CoroaSlot: React.FC<{ cat: DuelCategory; ganha: boolean; size?: number }> = ({ cat, ganha, size = 26 }) => (
  ganha ? (
    <span className="v2-duelo__coroa" style={{ width: size, height: size, background: CAT_META[cat].color }} aria-label={`Coroa de ${CAT_META[cat].label}: conquistada`} role="img">
      <svg width={Math.round(size * 0.54)} height={Math.round(size * 0.54)} viewBox="0 0 24 24" fill={CAT_META[cat].tinta} aria-hidden="true"><path d={P_COROA} /></svg>
    </span>
  ) : (
    <span className="v2-duelo__coroa v2-duelo__coroa--vazia" style={{ width: size, height: size }} aria-label={`Coroa de ${CAT_META[cat].label}: ainda não`} role="img" />
  )
);

// As 6 coroas de um jogador, na ordem das categorias.
export const CrownRow: React.FC<{ crowns: DuelCategory[]; size?: number }> = ({ crowns, size = 26 }) => (
  <span className="v2-duelo__coroas">
    {CATEGORIES.map(c => <CoroaSlot key={c} cat={c} ganha={crowns.includes(c)} size={size} />)}
  </span>
);

export const LeagueBadge: React.FC<{ leagueId: string; trophies: number; compact?: boolean }> = ({ leagueId, trophies, compact }) => {
  const l = LEAGUES.find(x => x.id === leagueId) || LEAGUES[0];
  return (
    <span className="v2-duelo__chip" title={`Liga ${l.name}: ${trophies} troféus`}>
      <FreedomIcon nome="trofeu" tamanho={18} />
      {!compact && <span style={{ color: l.color }}>{l.name}</span>}
      <span style={{ fontVariantNumeric: 'tabular-nums' }}>{trophies}</span>
    </span>
  );
};

// Folha genérica (celular: sobe de baixo; PC: no centro).
export const Folha: React.FC<{ titulo: string; onClose: () => void; children: React.ReactNode; rodape?: React.ReactNode }> = ({ titulo, onClose, children, rodape }) => {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="v2 v2-duelo-folha" role="dialog" aria-modal="true" aria-label={titulo} onClick={onClose}>
      <div className="v2-duelo-folha__caixa" onClick={e => e.stopPropagation()}>
        <span aria-hidden="true" className="v2-duelo-folha__alca" />
        <div className="v2-duelo__folha-topo">
          <h2>{titulo}</h2>
          <button type="button" className="v2-duelo__acao" onClick={onClose} aria-label="Fechar"><X size={20} /></button>
        </div>
        <div className="v2-duelo__folha-corpo">{children}</div>
        {rodape && <div style={{ marginTop: 18 }}>{rodape}</div>}
      </div>
    </div>
  );
};


export const timeLeftLabel = (deadline: number | null | undefined) => {
  if (!deadline) return '';
  const ms = deadline - Date.now();
  if (ms <= 0) return 'prazo acabando';
  const h = Math.floor(ms / 3600000);
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
  if (h >= 1) return `${h}h`;
  return `${Math.max(1, Math.floor(ms / 60000))} min`;
};

export const timeAgoLabel = (ts: number | null | undefined) => {
  if (!ts) return '';
  const m = Math.floor((Date.now() - ts) / 60000);
  if (m < 1) return 'agora';
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `há ${h}h`;
  return `há ${Math.floor(h / 24)}d`;
};

export const fr = (v: number) => `FR$ ${(v || 0).toFixed(2).replace('.', ',')}`;
