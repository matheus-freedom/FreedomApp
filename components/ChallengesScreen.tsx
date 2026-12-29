import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, Shuffle, Search, HelpCircle, User } from 'lucide-react';
import { showToast } from './Toast';
import { UserSession } from '../types';
import { Duel, DuelApiError, DuelMe, DuelSearchPlayer, duelApi, duelsNeedingMe } from '../services/duelApi';
import { CATEGORIES, CAT_META, LEAGUES, LEVEL_OPTIONS, MAX_TURNS, STAKES } from '../duelConfig';
import FreedomIcon from '../v2/FreedomIcon';
import DuelGame from './challenges/DuelGame';
import LeagueSection from './challenges/LeagueSection';
import { CatDot, CrownRow, Folha, LeagueBadge, PlayerAvatar, fr, timeAgoLabel, timeLeftLabel } from './challenges/ui';

// ════════════════════════════════════════════════════════════════
// DUELO DA ROLETA — lista de partidas (dentro da aba Games), v2
// ────────────────────────────────────────────────────────────────
// Visual da v2 (29/12), com a mesma lógica de antes:
//   • Sua vez / Esperando o adversário / Últimos duelos;
//   • seus números (liga, vitórias, acertos por categoria, prêmios do dia);
//   • folhas de Novo duelo, Qual seu nível? e Como jogar.
// A Liga em Grupo e os outros jogos ficam no hub da aba Games.
//
// Os dados vêm da function "duel" (services/duelApi.ts). A lista
// recarrega sozinha a cada 20s enquanto a tela está aberta: é assim
// que um convite ou "sua vez" aparece sem o aluno recarregar.
// ════════════════════════════════════════════════════════════════

interface ChallengesScreenProps {
  user: UserSession;
  onHome: () => void;
  onUserUpdate: (user: UserSession) => void;
  onBadgeChange?: (n: number) => void;
}

type View = { kind: 'hub' } | { kind: 'duel'; id: string } | { kind: 'league' };

const ChallengesScreen: React.FC<ChallengesScreenProps> = ({ user, onHome, onUserUpdate, onBadgeChange }) => {
  const [view, setView] = useState<View>({ kind: 'hub' });
  const [me, setMe] = useState<DuelMe | null>(null);
  const [duels, setDuels] = useState<Duel[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showNew, setShowNew] = useState<{ opponent?: DuelSearchPlayer } | null>(null);
  const [showLevel, setShowLevel] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const uid = user.userId;

  const refresh = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await duelApi.hub();
      setMe(data.me);
      setDuels(data.duels);
      setLoadError(null);
      onBadgeChange?.(duelsNeedingMe(data.duels, uid));
      // Saldo e XP podem ter mudado (prêmio, aposta): atualiza o app todo.
      const g = user.gamification;
      if (g.frBalance !== data.me.balance || g.xp !== data.me.xp) {
        onUserUpdate({ ...user, gamification: { ...g, frBalance: data.me.balance, xp: data.me.xp } });
      }
    } catch (e) {
      if (!silent) setLoadError(e instanceof Error ? e.message : 'Não foi possível carregar os duelos.');
    } finally { if (!silent) setLoading(false); }
  }, [uid, user, onUserUpdate, onBadgeChange]);

  useEffect(() => { refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Aluno sem nível que recebeu convite: pergunta o nível logo de cara
  // (senão ele clicaria em "Aceitar" e só receberia um aviso).
  const askedLevel = React.useRef(false);
  useEffect(() => {
    if (askedLevel.current || !me?.needLevel) return;
    if (duels.some(d => d.status === 'invited' && d.players[1] === uid)) { askedLevel.current = true; setShowLevel(true); }
  }, [me, duels, uid]);
  useEffect(() => {
    if (view.kind !== 'hub') return;
    const t = setInterval(() => { if (!document.hidden) refresh(true); }, 20000);
    return () => clearInterval(t);
  }, [view.kind, refresh]);

  const openNew = (opponent?: DuelSearchPlayer) => {
    if (me?.needLevel) { setShowLevel(true); return; }
    setShowNew({ opponent });
  };

  const rematch = async (opponentId: string, stake: number) => {
    try {
      const { duel } = await duelApi.create({ opponentId, stake: stake <= (me?.balance ?? 0) ? stake : 0 });
      showToast('Revanche enviada!', 'success');
      setView({ kind: 'duel', id: duel.id });
      refresh(true);
    } catch (e) {
      if (e instanceof DuelApiError && e.duelId) { setView({ kind: 'duel', id: e.duelId }); return; }
      showToast(e instanceof Error ? e.message : 'Não deu para criar a revanche.', 'error');
    }
  };

  // ── Sub-telas ─────────────────────────────────────────────────
  if (view.kind === 'duel') {
    return (
      <DuelGame
        key={view.id}
        duelId={view.id}
        initial={duels.find(d => d.id === view.id) || null}
        uid={uid}
        onBack={() => { setView({ kind: 'hub' }); refresh(true); }}
        onChanged={() => refresh(true)}
        onRematch={rematch}
      />
    );
  }
  if (view.kind === 'league') {
    return <LeagueSection user={user} onHome={() => setView({ kind: 'hub' })} />;
  }

  // ── Separação das listas ─────────────────────────────────────
  const invitesForMe = duels.filter(d => d.status === 'invited' && d.players[1] === uid);
  const myTurn = duels.filter(d => d.status === 'active' && d.turn === uid);
  const waiting = duels.filter(d => (d.status === 'active' && d.turn !== uid) || (d.status === 'invited' && d.players[0] === uid));
  const finished = duels.filter(d => d.status === 'finished').slice(0, 8);
  const abrir = (id: string) => setView({ kind: 'duel', id });

  return (
    <main className="v2 v2-tela v2-duelo v2-duelo--largo">
      {/* ── Topo ─────────────────────────────────────────────── */}
      <header className="v2-duelo__topo">
        <button type="button" className="v2-duelo__voltar" onClick={onHome} aria-label="Voltar aos Games"><ChevronLeft size={26} /></button>
        <div className="v2-duelo__titulo">
          <h1>Duelo da Roleta</h1>
          <p>Gire, acerte e junte 6 coroas. Cada um joga na sua hora.</p>
        </div>
        <button type="button" className="v2-duelo__acao" onClick={() => setShowRules(true)} aria-label="Como jogar"><HelpCircle size={20} /></button>
      </header>

      {me && (
        <div className="v2-duelo__chips">
          <LeagueBadge leagueId={me.league.id} trophies={me.trophies} />
          {me.levelSource === 'placement'
            ? <span className="v2-duelo__chip" title="Nível do seu nivelamento">Nível {me.level || '?'}</span>
            : <button type="button" className="v2-duelo__chip" onClick={() => setShowLevel(true)} title="Nível escolhido por você. Toque para mudar.">Nível {me.level || '?'}</button>}
          <span className="v2-duelo__chip"><FreedomIcon nome="moeda" tamanho={18} />{fr(me.balance)}</span>
        </div>
      )}

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '80px 0' }}><span className="v2-girando" /></div>
      ) : loadError ? (
        <div className="v2-duelo__vazio">
          <h2>Não conseguimos abrir os duelos</h2>
          <p>{loadError}</p>
          <button type="button" className="v2-botao v2-botao--principal" onClick={() => refresh()}>Tentar de novo</button>
        </div>
      ) : (
        <div className="v2-duelo__grade">
          {/* ── Coluna das partidas ─────────────────────────── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
            <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" style={{ height: 54, fontSize: 17 }} onClick={() => openNew()}>
              <FreedomIcon nome="espadas" tamanho={26} /> Novo duelo
            </button>

            {(invitesForMe.length > 0 || myTurn.length > 0) && (
              <Lista titulo="Sua vez" n={invitesForMe.length + myTurn.length}>
                {invitesForMe.map(d => <DuelRow key={d.id} duel={d} uid={uid} onOpen={() => abrir(d.id)} />)}
                {myTurn.map(d => <DuelRow key={d.id} duel={d} uid={uid} onOpen={() => abrir(d.id)} />)}
              </Lista>
            )}

            {waiting.length > 0 && (
              <Lista titulo="Esperando o adversário" n={waiting.length}>
                {waiting.map(d => <DuelRow key={d.id} duel={d} uid={uid} onOpen={() => abrir(d.id)} />)}
              </Lista>
            )}

            {invitesForMe.length + myTurn.length + waiting.length === 0 && (
              <div className="v2-duelo__vazio">
                <FreedomIcon nome="espadas" tamanho={56} />
                <h2>Nenhum duelo rolando</h2>
                <p>Chame um colega pelo @ ou deixe a gente sortear um adversário do seu nível.</p>
              </div>
            )}

            {finished.length > 0 && (
              <Lista titulo="Últimos duelos">
                {finished.map(d => <DuelRow key={d.id} duel={d} uid={uid} onOpen={() => abrir(d.id)} />)}
              </Lista>
            )}
          </div>

          {/* ── Coluna do jogador ─────────────────────────── */}
          {me && <PlayerPanel me={me} />}
        </div>
      )}

      {showNew && me && (
        <NewDuelSheet me={me} preset={showNew.opponent} onClose={() => setShowNew(null)}
          onCreated={(d) => { setShowNew(null); setView({ kind: 'duel', id: d.id }); refresh(true); }}
          onOpenExisting={(id) => { setShowNew(null); setView({ kind: 'duel', id }); }}
          onNeedLevel={() => { setShowNew(null); setShowLevel(true); }} />
      )}
      {showLevel && (
        <LevelSheet current={me?.level || null} onClose={() => setShowLevel(false)}
          onSaved={(m) => { setMe(m); setShowLevel(false); showToast(`Nível ${m.level} salvo! Bora duelar.`, 'success'); }} />
      )}
      {showRules && <RulesSheet onClose={() => setShowRules(false)} />}
    </main>
  );
};

// ════════════════════════════════════════════════════════════════

const Lista: React.FC<{ titulo: string; n?: number; children: React.ReactNode }> = ({ titulo, n, children }) => (
  <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
    <div className="v2-duelo__secao"><h2>{titulo}</h2>{n !== undefined && <span>{n}</span>}</div>
    <ul className="v2-duelo__lista">{children}</ul>
  </section>
);

const DuelRow: React.FC<{ duel: Duel; uid: string; onOpen: () => void }> = ({ duel, uid, onOpen }) => {
  const opp = duel.players[0] === uid ? duel.players[1] : duel.players[0];
  const info = duel.info[opp] || { username: '?', name: '?', photo: null, level: null };
  const mine = duel.crowns[uid] || [], theirs = duel.crowns[opp] || [];
  let status = '', cta = 'Ver', quente = false, cor: string | undefined;
  if (duel.status === 'invited' && duel.players[1] === uid) { status = `Te desafiou${duel.stake > 0 ? `, aposta de ${fr(duel.stake)}` : ''}`; cta = 'Responder'; quente = true; }
  else if (duel.status === 'invited') { status = `Convite enviado, expira em ${timeLeftLabel(duel.expiresAt)}`; }
  else if (duel.status === 'active' && duel.turn === uid) { status = `Sua vez, ${timeLeftLabel(duel.turnDeadline)} para jogar`; cta = 'Jogar'; quente = true; }
  else if (duel.status === 'active') { status = `Vez de ${info.username || 'adversário'}, ${timeAgoLabel(duel.updatedAt)}`; }
  else if (duel.status === 'finished') {
    const r = duel.winner === null ? 'Empate' : duel.winner === uid ? 'Vitória' : 'Derrota';
    const t = duel.rewards?.[uid]?.trophies;
    status = `${r}${t !== undefined ? `, ${t >= 0 ? '+' : ''}${t} troféus` : ''}`;
    cor = duel.winner === uid ? 'var(--verde)' : duel.winner === null ? undefined : '#F7A8B4';
  }
  return (
    <li>
      <button type="button" onClick={onOpen} className={`v2-duelo__linha${quente ? ' v2-duelo__linha--quente' : ''}`}>
        <PlayerAvatar photo={info.photo} name={info.username || info.name} size={46} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span className="v2-duelo__linha-nome"><b>{info.username || info.name}</b>{info.level && <span className="v2-duelo__nivel">{info.level}</span>}</span>
          <span className="v2-duelo__linha-sub" style={cor ? { color: cor } : undefined}>{status}</span>
          {duel.status !== 'invited' && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{mine.length} × {theirs.length}</span>
              <CrownRow crowns={mine} size={16} />
            </span>
          )}
        </span>
        <span className="v2-duelo__cta">{cta}</span>
      </button>
    </li>
  );
};

const PlayerPanel: React.FC<{ me: DuelMe }> = ({ me }) => {
  const league = LEAGUES.find(l => l.id === me.league.id) || LEAGUES[0];
  const next = me.nextLeague;
  const progress = next ? ((me.trophies - me.league.min) / (next.min - me.league.min)) * 100 : 100;
  const cats = CATEGORIES.map(c => {
    const v = me.catStats[c];
    return { c, t: v?.t || 0, pct: v && v.t ? Math.round((v.c / v.t) * 100) : null };
  });
  const rated = cats.filter(x => x.t >= 3 && x.pct !== null) as { c: typeof CATEGORIES[number]; t: number; pct: number }[];
  const best = rated.length ? rated.reduce((a, b) => (b.pct > a.pct ? b : a)) : null;
  const worst = rated.length > 1 ? rated.reduce((a, b) => (b.pct < a.pct ? b : a)) : null;

  return (
    <aside style={{ display: 'flex', flexDirection: 'column', gap: 12 }} aria-label="Seus números no Duelo">
      <section className="v2-cartao" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <FreedomIcon nome="trofeu" tamanho={44} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="v2-suave" style={{ fontSize: 13, fontWeight: 700 }}>Liga</div>
            <div style={{ fontSize: 20, fontWeight: 900, color: league.color }}>{league.name}</div>
          </div>
          <div style={{ fontSize: 24, fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}>{me.trophies}</div>
        </div>
        <div className="v2-duelo__barra-trilho" style={{ height: 10 }}><i style={{ width: `${Math.max(3, Math.min(100, progress))}%`, background: league.color }} /></div>
        <p className="v2-suave" style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>{next ? `Faltam ${next.min - me.trophies} troféus para a liga ${next.name}.` : 'Você está na liga mais alta.'}</p>
        <div className="v2-duelo__numeros">
          <div className="v2-duelo__numero"><strong>{me.wins}</strong><span>vitórias</span></div>
          <div className="v2-duelo__numero"><strong>{me.losses}</strong><span>derrotas</span></div>
          <div className="v2-duelo__numero"><strong>{me.crownsTotal}</strong><span>coroas</span></div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontWeight: 700 }}>
          <FreedomIcon nome="chama" tamanho={22} style={{ opacity: me.streak > 0 ? 1 : 0.4 }} />
          <span style={{ flex: 1 }}>{me.streak} vitória{me.streak === 1 ? '' : 's'} seguida{me.streak === 1 ? '' : 's'}</span>
          <span className="v2-suave" style={{ fontSize: 13 }}>recorde {me.bestStreak}</span>
        </div>
      </section>

      <section className="v2-cartao" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Acertos por categoria</h2>
        <div className="v2-duelo__barras">
          {cats.map(({ c, pct }) => (
            <div key={c} className="v2-duelo__barra">
              <span className="v2-duelo__barra-nome"><CatDot cat={c} size={24} />{CAT_META[c].label}</span>
              <span className="v2-duelo__barra-trilho"><i style={{ width: `${pct ?? 0}%`, background: CAT_META[c].color }} /></span>
              <span className="v2-duelo__barra-valor">{pct === null ? '—' : `${pct}%`}</span>
            </div>
          ))}
        </div>
        <p className="v2-suave" style={{ margin: 0, fontSize: 13, lineHeight: 1.5, fontWeight: 500 }}>
          {best && worst && best.c !== worst.c
            ? <>Seu forte é <b style={{ color: 'var(--texto)' }}>{CAT_META[best.c].label}</b>. Vale reforçar <b style={{ color: 'var(--texto)' }}>{CAT_META[worst.c].label}</b> nos exercícios do app.</>
            : 'Jogue alguns duelos para descobrir seu ponto forte.'}
        </p>
      </section>

      <section className="v2-cartao" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Prêmios de duelo hoje</h2>
        <Barra rotulo="XP" valor={me.daily.xp} max={me.dailyCap.xp} fmt={v => `${v}`} />
        <Barra rotulo="FR$" valor={me.daily.fr} max={me.dailyCap.fr} fmt={v => v.toFixed(2).replace('.', ',')} />
        <p className="v2-suave" style={{ margin: 0, fontSize: 13, lineHeight: 1.45, fontWeight: 500 }}>Não gastam sua cota de exercícios. Troféus e apostas não têm teto.</p>
      </section>
    </aside>
  );
};

const Barra: React.FC<{ rotulo: string; valor: number; max: number; fmt: (v: number) => string }> = ({ rotulo, valor, max, fmt }) => (
  <div className="v2-duelo__barra">
    <span style={{ width: 36, fontWeight: 800 }}>{rotulo}</span>
    <span className="v2-duelo__barra-trilho"><i style={{ width: `${Math.min(100, (valor / (max || 1)) * 100)}%`, background: 'var(--laranja)' }} /></span>
    <span className="v2-suave" style={{ fontVariantNumeric: 'tabular-nums', fontSize: 13 }}>{fmt(valor)} de {fmt(max)}</span>
  </div>
);

// ── Novo duelo ──────────────────────────────────────────────────
const NewDuelSheet: React.FC<{
  me: DuelMe; preset?: DuelSearchPlayer; onClose: () => void;
  onCreated: (d: Duel) => void; onOpenExisting: (id: string) => void; onNeedLevel: () => void;
}> = ({ me, preset, onClose, onCreated, onOpenExisting, onNeedLevel }) => {
  const [mode, setMode] = useState<'friend' | 'random'>('friend');
  const [q, setQ] = useState('');
  const [results, setResults] = useState<DuelSearchPlayer[]>([]);
  const [searching, setSearching] = useState(false);
  const [target, setTarget] = useState<DuelSearchPlayer | null>(preset || null);
  const [stake, setStake] = useState(0);
  const [creating, setCreating] = useState(false);

  // Busca com "respiro" de 350 ms: não dispara uma chamada por letra.
  useEffect(() => {
    if (mode !== 'friend') return;
    let alive = true;
    setSearching(true);
    const t = setTimeout(async () => {
      try { const r = await duelApi.search(q); if (alive) setResults(r.players); }
      catch { if (alive) setResults([]); }
      finally { if (alive) setSearching(false); }
    }, q ? 350 : 0);
    return () => { alive = false; clearTimeout(t); };
  }, [q, mode]);

  const create = async () => {
    if (creating) return;
    if (mode === 'friend' && !target) { showToast('Escolha quem você quer desafiar.', 'info'); return; }
    setCreating(true);
    try {
      const { duel } = await duelApi.create(mode === 'random' ? { random: true, stake } : { opponentId: target!.uid, stake });
      showToast(mode === 'random' ? `Sorteamos ${duel.info[duel.players[1]]?.username}! Convite enviado.` : 'Convite enviado!', 'success');
      onCreated(duel);
    } catch (e) {
      if (e instanceof DuelApiError && e.code === 'NEED_LEVEL') { onNeedLevel(); return; }
      if (e instanceof DuelApiError && e.duelId) { showToast(e.message, 'info'); onOpenExisting(e.duelId); return; }
      showToast(e instanceof Error ? e.message : 'Não deu para criar o duelo.', 'error');
    } finally { setCreating(false); }
  };

  const textoBotao = mode === 'random' ? 'Sortear e desafiar' : target ? `Desafiar ${target.username}` : 'Escolha um adversário';
  return (
    <Folha titulo="Novo duelo" onClose={onClose} rodape={
      <button type="button" onClick={create} disabled={creating || (mode === 'friend' && !target)} className="v2-botao v2-botao--principal v2-botao--largo" style={{ height: 54, fontSize: 17 }}>
        {creating ? <span className="v2-girando v2-girando--escuro" /> : textoBotao}
      </button>
    }>
      <div role="radiogroup" aria-label="Contra quem" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span className="v2-duelo__rotulo" style={{ marginBottom: 0 }}>Contra quem?</span>
        <button type="button" role="radio" aria-checked={mode === 'friend'} className="v2-duelo__escolha" onClick={() => setMode('friend')}>
          <span className="v2-duelo__escolha-icone"><User size={20} /></span>
          <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: 'block', fontSize: 16 }}>Um colega</b><span className="v2-suave" style={{ fontSize: 13, fontWeight: 500 }}>Escolha pelo nome ou pelo @usuário.</span></span>
          <span className="v2-duelo__escolha-radio" aria-hidden="true" />
        </button>
        <button type="button" role="radio" aria-checked={mode === 'random'} className="v2-duelo__escolha" onClick={() => setMode('random')}>
          <span className="v2-duelo__escolha-icone"><Shuffle size={20} /></span>
          <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: 'block', fontSize: 16 }}>Sorteio</b><span className="v2-suave" style={{ fontSize: 13, fontWeight: 500 }}>Sorteamos um aluno ativo. Cada um responde perguntas do próprio nível.</span></span>
          <span className="v2-duelo__escolha-radio" aria-hidden="true" />
        </button>
      </div>

      {mode === 'friend' && (
        <div>
          <div style={{ position: 'relative' }}>
            <Search size={18} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--inativo)' }} />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Digite o @ ou o nome" aria-label="Buscar colega" className="v2-duelo__campo" style={{ paddingLeft: 42 }} />
          </div>
          <p className="v2-suave" style={{ margin: '12px 0 6px', fontSize: 13, fontWeight: 700 }}>{q.trim().length >= 2 ? 'Resultados' : 'Sugestões'}</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 240, overflowY: 'auto' }}>
            {searching && <div style={{ display: 'flex', justifyContent: 'center', padding: 12 }}><span className="v2-girando" /></div>}
            {!searching && results.length === 0 && <p className="v2-suave" style={{ textAlign: 'center', fontSize: 14, padding: 12, margin: 0 }}>Ninguém encontrado.</p>}
            {!searching && results.map(p => (
              <button key={p.uid} type="button" onClick={() => setTarget(p)} aria-pressed={target?.uid === p.uid} className="v2-duelo__escolha" style={{ padding: 10 }}>
                <PlayerAvatar photo={p.photo} name={p.username || p.name} size={36} />
                <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: 'block', fontSize: 15 }}>{p.username}</b><span className="v2-suave" style={{ fontSize: 13 }}>{p.name}</span></span>
                {p.level && <span className="v2-duelo__nivel">{p.level}</span>}
              </button>
            ))}
          </div>
        </div>
      )}

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span className="v2-duelo__rotulo">Aposta</span>
          <span className="v2-suave" style={{ fontSize: 13, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>Seu saldo <FreedomIcon nome="moeda" tamanho={16} />{fr(me.balance)}</span>
        </div>
        <div className="v2-duelo__opcoes-linha" role="radiogroup" aria-label="Aposta">
          {STAKES.map(s => (
            <button key={s} type="button" role="radio" aria-checked={stake === s} disabled={s > me.balance} onClick={() => setStake(s)} className="v2-duelo__opcao-pilula">
              {s === 0 ? 'Sem aposta' : `FR$ ${s}`}
            </button>
          ))}
        </div>
        <p className="v2-suave" style={{ margin: '8px 0 0', fontSize: 13, lineHeight: 1.45, fontWeight: 500 }}>
          {stake > 0 ? `Você e o adversário colocam ${fr(stake)} cada. Quem vencer leva ${fr(stake * 2)}. Empate, recusa ou convite vencido devolvem a aposta.` : 'Sem aposta, o duelo vale troféus, XP e o prêmio de vitória.'}
        </p>
      </div>
    </Folha>
  );
};

// ── "Qual seu nível?" ───────────────────────────────────────────
const LevelSheet: React.FC<{ current: string | null; onClose: () => void; onSaved: (m: DuelMe) => void }> = ({ current, onClose, onSaved }) => {
  const [sel, setSel] = useState<string | null>(current);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!sel || saving) return;
    setSaving(true);
    try { const { me } = await duelApi.setLevel(sel); onSaved(me); }
    catch (e) { showToast(e instanceof Error ? e.message : 'Não deu para salvar.', 'error'); }
    finally { setSaving(false); }
  };
  return (
    <Folha titulo="Qual seu nível?" onClose={onClose} rodape={
      <button type="button" onClick={save} disabled={!sel || saving} className="v2-botao v2-botao--principal v2-botao--largo" style={{ height: 54, fontSize: 17 }}>
        {saving ? <span className="v2-girando v2-girando--escuro" /> : 'Salvar nível'}
      </button>
    }>
      <p className="v2-suave" style={{ margin: '-6px 0 0', fontSize: 14, lineHeight: 1.5, fontWeight: 500 }}>Assim as perguntas dos duelos ficam na medida certa. Quando você fizer o nivelamento, ele passa a valer no lugar desta escolha.</p>
      <div role="radiogroup" aria-label="Nível" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {LEVEL_OPTIONS.map(o => (
          <button key={o.level} type="button" role="radio" aria-checked={sel === o.level} onClick={() => setSel(o.level)} className="v2-duelo__escolha">
            <span className="v2-duelo__escolha-icone" style={{ fontWeight: 900, fontSize: 15 }}>{o.level}</span>
            <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: 'block', fontSize: 15 }}>{o.title}</b><span className="v2-suave" style={{ fontSize: 13, fontWeight: 500 }}>{o.desc}</span></span>
            <span className="v2-duelo__escolha-radio" aria-hidden="true" />
          </button>
        ))}
      </div>
    </Folha>
  );
};

const RulesSheet: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <Folha titulo="Como jogar" onClose={onClose}>
    <ol className="v2-duelo__regras">
      <Regra n={1} titulo="Gire a roleta">Ela cai em uma das 6 categorias ou na Coroa.</Regra>
      <Regra n={2} titulo="Responda">Você tem 25 segundos (40 em Leitura e Listening). Acertou, gira de novo. Errou, a vez passa.</Regra>
      <Regra n={3} titulo="3 acertos valem uma chance de coroa">O medidor enche a cada acerto. Cheio, você escolhe uma categoria e responde a pergunta da coroa. Cair na fatia Coroa também dá essa chance.</Regra>
      <Regra n={4} titulo="Junte as 6 coroas">Quem conquistar todas primeiro vence. Se ninguém conseguir em {MAX_TURNS} rodadas, vence quem tiver mais coroas (desempate: mais acertos).</Regra>
      <Regra n={5} titulo="Ajudas">Em cada duelo você tem um 50/50, que tira duas erradas, e uma troca de pergunta.</Regra>
      <Regra n={6} titulo="Cada um no seu tempo">Você tem 48 horas para jogar a sua vez. Passou disso, é W.O.</Regra>
    </ol>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
      {CATEGORIES.map(c => (
        <span key={c} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 8, borderRadius: 12, background: 'var(--superficie-2)', fontSize: 14, fontWeight: 700 }}><CatDot cat={c} size={26} />{CAT_META[c].label}</span>
      ))}
    </div>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: 14, borderRadius: 14, background: 'var(--superficie-2)', fontSize: 14, lineHeight: 1.5, fontWeight: 500 }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><FreedomIcon nome="coroa" tamanho={20} /><b>Vitória:</b> +30 troféus, 50 XP (+5 por coroa) e FR$ 0,50.</span>
      <span className="v2-suave">Derrota: −10 troféus e 15 XP pela participação. Desistir ou W.O.: −20 troféus.</span>
      <span className="v2-suave">Suas perguntas seguem o seu nível; as do colega seguem o dele.</span>
    </div>
  </Folha>
);

const Regra: React.FC<{ n: number; titulo: string; children: React.ReactNode }> = ({ n, titulo, children }) => (
  <li><span>{n}</span><div><b>{titulo}</b><p>{children}</p></div></li>
);

export default ChallengesScreen;
