import React, { useCallback, useEffect, useState } from 'react';
import { ChevronRight, Loader2, Play, Presentation, Shuffle, User, Users, X, Zap } from 'lucide-react';
import { showToast } from './Toast';
import { UserSession } from '../types';
import { GameKind, GameRoom, GamesApiError, GamesMe, QuizCat, gamesApi } from '../services/gamesApi';
import { duelApi, duelsNeedingMe } from '../services/duelApi';
import { api } from '../services/api';
import { gameAudio } from '../services/gameAudio';
import { CAT_META, LEVEL_OPTIONS } from '../duelConfig';
import FreedomIcon from '../v2/FreedomIcon';
import ChallengesScreen from './ChallengesScreen';
import LeagueSection from './challenges/LeagueSection';
import GameRoomScreen from './games/GameRoomScreen';
import { Pill } from './games/RoomLobby';
import { ANSWER_STYLES, GZ, GameStyles, LEVELS, SoundToggles } from './games/theme';
import { fr } from './challenges/ui';
import GameInviteBanner from './GameInviteBanner';

// ════════════════════════════════════════════════════════════════
// ABA GAMES (antiga "Desafios")
// ────────────────────────────────────────────────────────────────
//   • Quiz Party (estilo Kahoot): sozinho, partida rápida, sala com
//     código ou modo professor (telão).
//   • Draw It! (estilo Gartic): desenhar e adivinhar em inglês.
//   • Duelo da Roleta e Liga em Grupo: os modos que já existiam,
//     agora morando aqui dentro.
// O visual desta aba é próprio (ver games/theme.tsx) e tem trilha
// sonora e efeitos (services/gameAudio.ts), com botão de mudo.
// ════════════════════════════════════════════════════════════════

interface Props {
  user: UserSession;
  onHome: () => void;
  onUserUpdate: (user: UserSession) => void;
  onBadgeChange?: (n: number) => void;
  initialJoin?: string | null;
  onJoinConsumed?: () => void;
}

type View = { kind: 'hub' } | { kind: 'room'; id: string; seed?: GameRoom | null } | { kind: 'duel' } | { kind: 'league' };
type Hub = Awaited<ReturnType<typeof gamesApi.hub>>;
type CreateKind = { game: GameKind; mode: 'solo' | 'party' };

const GamesScreen: React.FC<Props> = ({ user, onHome, onUserUpdate, onBadgeChange, initialJoin, onJoinConsumed }) => {
  const uid = user.userId;
  const [view, setView] = useState<View>({ kind: 'hub' });
  const [hub, setHub] = useState<Hub | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [duelBadge, setDuelBadge] = useState(0);
  // Convites de liga ainda sem resposta (o card da Liga mostra o selo).
  const [ligaConvites, setLigaConvites] = useState(0);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [create, setCreate] = useState<CreateKind | null>(null);
  const [askLevel, setAskLevel] = useState<{ then?: () => void } | null>(null);
  // Linha do jogo aberta no Início dos Games (mostra os botões de jogar).
  const [aberto, setAberto] = useState<GameKind | null>(null);

  const refresh = useCallback(async () => {
    try {
      const h = await gamesApi.hub();
      setHub(h); setError(null);
      const g = user.gamification;
      if (g.xp !== h.me.xp || g.frBalance !== h.me.balance) onUserUpdate({ ...user, gamification: { ...g, xp: h.me.xp, frBalance: h.me.balance } });
    } catch (e) { setError(e instanceof Error ? e.message : 'Não deu para abrir os games.'); }
    finally { setLoading(false); }
    duelApi.hub().then((r) => { const n = duelsNeedingMe(r.duels, uid); setDuelBadge(n); onBadgeChange?.(n); }).catch(() => {});
    api.getChallenges().then((cs) => {
      const agora = Date.now();
      setLigaConvites(cs.filter(c => c.status === 'active' && c.endDate > agora && (c.pendingInvites || []).includes(uid) && !(c.participantIds || []).includes(uid)).length);
    }).catch(() => {});
  }, [uid, user, onUserUpdate, onBadgeChange]);

  useEffect(() => { refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Fundo com as formas de jogo enquanto a aba está aberta (ver theme.css).
  useEffect(() => { document.body.classList.add('v2-games-fundo'); return () => document.body.classList.remove('v2-games-fundo'); }, []);
  // Ao sair da aba, a música para.

  const openRoom = (r: GameRoom) => setView({ kind: 'room', id: r.id, seed: r });
  const backToHub = () => { setView({ kind: 'hub' }); refresh(); };

  const run = async (key: string, fn: () => Promise<{ room: GameRoom }>, needLevelRetry?: () => void) => {
    if (busy) return;
    setBusy(key);
    gameAudio.fx('click');
    try { const r = await fn(); openRoom(r.room); }
    catch (e) {
      if (e instanceof GamesApiError && e.code === 'NEED_LEVEL') { setAskLevel({ then: needLevelRetry }); return; }
      showToast(e instanceof Error ? e.message : 'Não deu certo. Tente de novo.', 'error');
    } finally { setBusy(null); }
  };

  const joinCode = (c = code) => {
    const clean = c.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length !== 5) { showToast('O código tem 5 letras/números.', 'info'); return; }
    run('join', () => gamesApi.join(clean));
  };
  const quick = (game: GameKind) => run(`quick-${game}`, async () => {
    const r = await gamesApi.quick(game);
    showToast(r.matched ? 'Achamos uma sala! Bora jogar.' : 'Sala criada! Assim que mais alguém entrar, a partida começa.', 'success');
    return r;
  }, () => quick(game));

  // Convite aceito em outra tela do app: entra direto.
  useEffect(() => {
    if (!initialJoin) return;
    onJoinConsumed?.();
    run('join', () => gamesApi.join(initialJoin));
  }, [initialJoin]); // eslint-disable-line react-hooks/exhaustive-deps

  const needLevelThen = (fn: () => void) => { if (hub?.me.needLevel) setAskLevel({ then: fn }); else fn(); };

  // ── Sub-telas ─────────────────────────────────────────────────
  const shell = (children: React.ReactNode) => (
    <div className="gz gz-bg min-h-[calc(100vh-80px)] -mx-0">
      <GameStyles />
      <div className="max-w-6xl mx-auto p-4 md:p-6 pb-24">{children}</div>
    </div>
  );
  if (view.kind === 'room') return shell(<GameRoomScreen key={view.id} roomId={view.id} seed={view.seed} uid={uid} onExit={backToHub} onOpenRoom={openRoom} />);
  // Duelo e Liga mantêm o visual escuro original do app (foram
  // desenhados para ele: título branco, cartões #2a2a2a).
  if (view.kind === 'duel') return <div><ChallengesScreen user={user} onHome={backToHub} onUserUpdate={onUserUpdate} onBadgeChange={(n) => { setDuelBadge(n); onBadgeChange?.(n); }} /></div>;
  if (view.kind === 'league') return <div><LeagueSection user={user} onHome={backToHub} /></div>;

  const me: GamesMe | undefined = hub?.me;

  return (
    <main className="v2 v2-tela v2-games gz">
      <GameStyles />
      <header className="v2-games__topo">
        <h1 className="v2-games__titulo">Games</h1>
        <div className="v2-games__chips">
          {me && (
            <button type="button" className="v2-pilula" onClick={() => me.levelSource !== 'placement' && setAskLevel({})}
              style={{ border: 0, font: 'inherit', fontSize: 14, cursor: me.levelSource === 'placement' ? 'default' : 'pointer' }}
              title={me.levelSource === 'placement' ? 'Nível do seu nivelamento' : 'Toque para mudar seu nível'}>
              Nível {me.level || '?'}
            </button>
          )}
          {me && <span className="v2-pilula" style={{ fontSize: 14 }}><FreedomIcon nome="moeda" tamanho={18} /> {fr(me.balance)}</span>}
          <SoundToggles compact />
        </div>
      </header>

      {loading ? (
        <div className="flex justify-center py-24"><Loader2 className="w-10 h-10 animate-spin" style={{ color: GZ.orange }} /></div>
      ) : error ? (
        <div className="v2-cartao" style={{ textAlign: 'center', padding: 24 }}>
          <p style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Não conseguimos abrir os games.</p>
          <p className="v2-suave" style={{ margin: '4px 0 0' }}>{error}</p>
          <button type="button" onClick={() => { setLoading(true); refresh(); }} className="v2-botao v2-botao--principal" style={{ marginTop: 16 }}>Tentar de novo</button>
        </div>
      ) : (
        <>
          {hub?.current && (
            <button type="button" onClick={() => run('rejoin', () => gamesApi.rejoin(hub.current!.id))} className="v2-games__voltar">
              <span className="v2-games__icone" style={{ background: 'var(--fundo)', color: 'var(--laranja)' }}><Play className="w-5 h-5" fill="currentColor" /></span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontWeight: 800, fontSize: 16 }}>Você está numa partida</span>
                <span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>{hub.current.game === 'quiz' ? 'Quiz Party' : 'Draw It!'}{hub.current.code ? `, sala ${hub.current.code}` : ''}</span>
              </span>
              <span style={{ fontWeight: 800 }}>Voltar</span>
            </button>
          )}

          {/* Entrar com código */}
          <form onSubmit={(e) => { e.preventDefault(); joinCode(); }} className="v2-games__codigo">
            <label htmlFor="gz-code">Tem um código de sala?</label>
            <input id="gz-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5))}
              placeholder="ABC12" inputMode="text" autoComplete="off" autoCapitalize="characters" aria-label="Código da sala" />
            <button type="submit" disabled={code.length !== 5 || !!busy}>
              {busy === 'join' ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Entrar'}
            </button>
          </form>

          {/* Os 4 jogos */}
          <ul className="v2-games__lista">
            <JogoLinha cor="#E5566B" icone={<FreedomIcon nome="espadas" tamanho={36} />} titulo="Duelo da Roleta"
              selo={duelBadge > 0 ? `${duelBadge} na sua vez` : null}
              desc="Gire, acerte e junte 6 coroas. Cada um joga na sua hora." onClick={() => setView({ kind: 'duel' })} />
            <JogoLinha cor="#5B8DEF" icone={<FreedomIcon nome="raio" tamanho={36} />} titulo="Quiz Party" aberto={aberto === 'quiz'}
              extra={(hub?.open.quiz || 0) > 0 ? `${hub!.open.quiz} ${hub!.open.quiz > 1 ? 'salas abrindo' : 'sala abrindo'} agora` : null}
              desc="Todos respondem a mesma pergunta. Quem acerta mais rápido ganha mais." onClick={() => setAberto(a => (a === 'quiz' ? null : 'quiz'))}>
              <button type="button" onClick={() => needLevelThen(() => setCreate({ game: 'quiz', mode: 'solo' }))} className="v2-botao v2-botao--principal"><User className="w-4 h-4" /> Jogar sozinho</button>
              <button type="button" onClick={() => needLevelThen(() => quick('quiz'))} disabled={!!busy} className="v2-botao">
                {busy === 'quick-quiz' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shuffle className="w-4 h-4" />} Partida rápida
              </button>
              <button type="button" onClick={() => needLevelThen(() => setCreate({ game: 'quiz', mode: 'party' }))} className="v2-botao"><Users className="w-4 h-4" /> Criar sala</button>
            </JogoLinha>
            <JogoLinha cor="#3DB39B" icone={<FreedomIcon nome="lapis" tamanho={36} />} titulo="Draw It!" aberto={aberto === 'draw'}
              extra={(hub?.open.draw || 0) > 0 ? `${hub!.open.draw} ${hub!.open.draw > 1 ? 'salas abrindo' : 'sala abrindo'} agora` : null}
              desc="Um desenha, os outros adivinham a palavra em inglês." onClick={() => setAberto(a => (a === 'draw' ? null : 'draw'))}>
              <button type="button" onClick={() => needLevelThen(() => quick('draw'))} disabled={!!busy} className="v2-botao v2-botao--principal">
                {busy === 'quick-draw' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shuffle className="w-4 h-4" />} Partida rápida
              </button>
              <button type="button" onClick={() => needLevelThen(() => setCreate({ game: 'draw', mode: 'party' }))} className="v2-botao"><Users className="w-4 h-4" /> Criar sala</button>
            </JogoLinha>
            <JogoLinha cor="#F2C14E" icone={<FreedomIcon nome="trofeu" tamanho={36} />} titulo="Liga em Grupo"
              selo={ligaConvites > 0 ? `${ligaConvites} ${ligaConvites > 1 ? 'convites' : 'convite'}` : null}
              desc="Corrida de XP com os amigos: cada exercício do app conta pontos." onClick={() => setView({ kind: 'league' })} />
          </ul>

          {me && <Premios me={me} />}
        </>
      )}

      <GameInviteBanner uid={uid} onJoin={(c) => run('join', () => gamesApi.join(c))} />
      {create && me && (
        <CreateModal kind={create} me={me} onClose={() => setCreate(null)}
          onCreate={(opts) => { setCreate(null); run('create', () => gamesApi.create(opts)); }} />
      )}
      {askLevel !== null && (
        <LevelModal current={me?.level || null} onClose={() => setAskLevel(null)}
          onSaved={async () => { const after = askLevel.then; setAskLevel(null); await refresh(); showToast('Nível salvo!', 'success'); after?.(); }} />
      )}
    </main>
  );
};

// ── Linha de um jogo no Início dos Games ──────────────────────────
// Com filhos (botões de jogar), a linha abre e fecha no lugar; sem
// filhos, é um atalho direto (Duelo, Liga).
const JogoLinha: React.FC<{ cor: string; icone: React.ReactNode; titulo: string; desc: string; selo?: string | null; extra?: string | null; aberto?: boolean; onClick: () => void; children?: React.ReactNode }> = ({ cor, icone, titulo, desc, selo, extra, aberto, onClick, children }) => (
  <li className={`v2-games__jogo${aberto ? ' aberto' : ''}`}>
    <button type="button" className="v2-games__linha" onClick={onClick} aria-expanded={children ? !!aberto : undefined}>
      <span className="v2-games__icone" style={{ background: `${cor}2E`, boxShadow: `inset 0 0 0 1.5px ${cor}66` }} aria-hidden>{icone}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span className="v2-games__nome">{titulo}{selo && <span className="v2-games__selo">{selo}</span>}</span>
        <span className="v2-games__desc">{desc}</span>
        {extra && <span className="v2-games__extra"><Zap className="w-3.5 h-3.5" aria-hidden /> {extra}</span>}
      </span>
      <ChevronRight className="w-5 h-5 v2-games__seta" aria-hidden />
    </button>
    {children && aberto && <div className="v2-games__acoes">{children}</div>}
  </li>
);

// Quanto o aluno já ganhou hoje nos games (tem teto diário).
const Premios: React.FC<{ me: GamesMe }> = ({ me }) => (
  <section className="v2-cartao v2-games__premios" aria-label="Prêmios dos games hoje">
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
      <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Prêmios dos games hoje</h2>
      <span className="v2-suave" style={{ fontSize: 13, fontWeight: 600 }}>Não gasta sua cota</span>
    </div>
    <div className="v2-games__barras">
      <Barra rotulo="XP" valor={me.daily.xp} max={me.dailyCap.xp} cor="var(--texto)" fmt={(v) => `${v}`} />
      <Barra rotulo="FR$" valor={me.daily.fr} max={me.dailyCap.fr} cor="var(--dourado)" fmt={(v) => (Number.isInteger(v) ? `${v}` : v.toFixed(2).replace('.', ','))} />
    </div>
  </section>
);
const Barra: React.FC<{ rotulo: string; valor: number; max: number; cor: string; fmt: (v: number) => string }> = ({ rotulo, valor, max, cor, fmt }) => (
  <div>
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, fontWeight: 700 }}>
      <span>{rotulo}</span><span className="v2-suave">{fmt(valor)} de {fmt(max)}</span>
    </div>
    <div style={{ height: 6, borderRadius: 3, background: 'var(--superficie-2)', marginTop: 6 }} aria-hidden>
      <div style={{ width: `${Math.min(100, (valor / Math.max(1, max)) * 100)}%`, height: 6, borderRadius: 3, background: cor }} />
    </div>
  </div>
);

// ── Criar partida ────────────────────────────────────────────────
const QUIZ_CATS: QuizCat[] = ['grammar', 'vocabulary', 'reading', 'listening', 'travel', 'everyday'];
const CreateModal: React.FC<{ kind: CreateKind; me: GamesMe; onClose: () => void; onCreate: (o: Parameters<typeof gamesApi.create>[0]) => void }> = ({ kind, me, onClose, onCreate }) => {
  const [level, setLevel] = useState(me.level || 'A1');
  const [count, setCount] = useState(10);
  const [cats, setCats] = useState<QuizCat[]>([...QUIZ_CATS]);
  const [hostPlays, setHostPlays] = useState(true);
  const [rounds, setRounds] = useState(2);
  const [drawMs, setDrawMs] = useState(80000);
  const quiz = kind.game === 'quiz';
  const solo = kind.mode === 'solo';
  const toggleCat = (c: QuizCat) => setCats((l) => (l.includes(c) ? (l.length > 1 ? l.filter((x) => x !== c) : l) : [...l, c]));
  const submit = () => onCreate(quiz
    ? { game: 'quiz', mode: kind.mode, level, hostPlays: solo ? true : hostPlays, settings: { count, cats } }
    : { game: 'draw', mode: 'party', level, settings: { rounds, drawMs } });
  return (
    <div className="fixed inset-0 z-[650] flex items-end sm:items-center justify-center sm:p-4" style={{ background: 'rgba(34,34,34,.55)' }} onClick={onClose}>
      <div className="gz gz-card w-full max-w-lg p-5 md:p-6 gz-pop max-h-[92vh] overflow-y-auto gz-scroll" onClick={(e) => e.stopPropagation()} role="dialog"
        aria-label={solo ? 'Jogar sozinho' : 'Criar sala'}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-2xl font-bold">{solo ? 'Quiz sozinho' : quiz ? 'Nova sala de Quiz Party' : 'Nova sala de Draw It!'}</h3>
          <button onClick={onClose} className="p-2 gz-focus rounded-lg" aria-label="Fechar"><X className="w-5 h-5" /></button>
        </div>
        <div className="space-y-5">
          {quiz && !solo && (
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setHostPlays(true)} aria-pressed={hostPlays} className="gz-btn flex-col py-3.5" style={{ background: hostPlays ? GZ.orange : GZ.grapeDeep, color: hostPlays ? GZ.ink : GZ.text }}>
                <Users className="w-6 h-6" /> Eu jogo também
              </button>
              <button onClick={() => setHostPlays(false)} aria-pressed={!hostPlays} className="gz-btn flex-col py-3.5" style={{ background: !hostPlays ? GZ.orange : GZ.grapeDeep, color: !hostPlays ? GZ.ink : GZ.text }}>
                <Presentation className="w-6 h-6" /> Só apresento
              </button>
              <p className="col-span-2 gz-read text-sm" style={{ color: GZ.muted }}>
                {hostPlays ? 'Você joga junto com os colegas.' : 'Modo professor: sua tela vira o telão (compartilhe na aula) e os alunos respondem no celular.'}
              </p>
            </div>
          )}
          <div>
            <p className="text-sm mb-2" style={{ color: GZ.muted }}>Nível {quiz ? 'das perguntas' : 'das palavras'}</p>
            <div className="flex flex-wrap gap-2">{LEVELS.map((l) => <Pill key={l} on={level === l} onClick={() => setLevel(l)}>{l}</Pill>)}</div>
          </div>
          {quiz ? (
            <>
              <div>
                <p className="text-sm mb-2" style={{ color: GZ.muted }}>Quantas perguntas</p>
                <div className="flex gap-2">{[5, 10, 15].map((n) => <Pill key={n} on={count === n} onClick={() => setCount(n)}>{n}</Pill>)}</div>
              </div>
              <div>
                <p className="text-sm mb-2" style={{ color: GZ.muted }}>Categorias</p>
                <div className="flex flex-wrap gap-2">{QUIZ_CATS.map((c) => <Pill key={c} on={cats.includes(c)} onClick={() => toggleCat(c)}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><FreedomIcon nome={CAT_META[c].icone} tamanho={18} />{CAT_META[c].label}</span></Pill>)}</div>
              </div>
            </>
          ) : (
            <>
              <div>
                <p className="text-sm mb-2" style={{ color: GZ.muted }}>Rodadas (cada um desenha uma vez por rodada)</p>
                <div className="flex gap-2">{[1, 2, 3].map((n) => <Pill key={n} on={rounds === n} onClick={() => setRounds(n)}>{n}</Pill>)}</div>
              </div>
              <div>
                <p className="text-sm mb-2" style={{ color: GZ.muted }}>Tempo para desenhar</p>
                <div className="flex gap-2">{[60000, 80000, 100000].map((n) => <Pill key={n} on={drawMs === n} onClick={() => setDrawMs(n)}>{n / 1000}s</Pill>)}</div>
              </div>
            </>
          )}
        </div>
        <button onClick={submit} className="gz-btn gz-btn-orange w-full mt-6 text-lg py-3.5"><Play className="w-5 h-5" /> {solo ? 'Começar' : 'Criar sala'}</button>
      </div>
    </div>
  );
};

// "Qual seu nível?" — o mesmo do Duelo (fica salvo para os dois).
const LevelModal: React.FC<{ current: string | null; onClose: () => void; onSaved: () => void }> = ({ current, onClose, onSaved }) => {
  const [sel, setSel] = useState<string | null>(current);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!sel || saving) return;
    setSaving(true);
    try { await duelApi.setLevel(sel); onSaved(); }
    catch (e) { showToast(e instanceof Error ? e.message : 'Não deu para salvar.', 'error'); }
    finally { setSaving(false); }
  };
  return (
    <div className="fixed inset-0 z-[660] flex items-center justify-center p-4" style={{ background: 'rgba(34,34,34,.55)' }} onClick={onClose}>
      <div className="gz gz-card w-full max-w-md p-6 gz-pop max-h-[92vh] overflow-y-auto gz-scroll" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Qual seu nível?">
        <h3 className="text-2xl font-bold">Qual seu nível?</h3>
        <p className="gz-read text-sm mt-1 mb-4" style={{ color: GZ.muted }}>Assim as perguntas e palavras ficam na medida certa. Quando você fizer o nivelamento, ele passa a valer no lugar desta escolha.</p>
        <div className="space-y-2">
          {LEVEL_OPTIONS.map((o) => (
            <button key={o.level} onClick={() => setSel(o.level)} aria-pressed={sel === o.level}
              className="w-full flex items-center gap-3 p-3 text-left gz-inset gz-focus" style={{ outline: sel === o.level ? `3px solid ${GZ.orange}` : undefined }}>
              <span className="w-11 h-11 rounded-xl flex items-center justify-center font-bold" style={{ background: sel === o.level ? GZ.orange : GZ.panelHi, color: sel === o.level ? GZ.ink : GZ.text, border: `2px solid ${GZ.ink}` }}>{o.level}</span>
              <span><span className="block font-semibold">{o.title}</span><span className="gz-read block text-xs" style={{ color: GZ.muted }}>{o.desc}</span></span>
            </button>
          ))}
        </div>
        <button onClick={save} disabled={!sel || saving} className="gz-btn gz-btn-orange w-full mt-5 text-lg">{saving ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Salvar nível'}</button>
      </div>
    </div>
  );
};

export default GamesScreen;
