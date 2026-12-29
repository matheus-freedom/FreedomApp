import React, { useEffect, useMemo, useState } from 'react';
import { Flame, Coins, ChevronRight, Play, Swords, GraduationCap, Check } from 'lucide-react';
import { UserSession } from '../types';
import { api } from '../services/api';
import { getDailyUsage } from '../dailyLimit';
import {
  JOURNEYS, JourneyId, JourneyKind, JourneyNode, JourneyProgressDoc, SEASONS, KIND_META,
  journeyOverview, seasonsSkippedByPlacement, nodeKeyOf,
} from '../journeys';

// ════════════════════════════════════════════════════════════════
// Início da v2 (tela "Palco" aprovada em 17/12).
// O que mostra, de cima para baixo:
//   1. Saudação + ofensiva + saldo de Freedom Coins.
//   2. "Continue de onde parou": o próximo exercício da jornada que
//      o aluno estava fazendo (o único botão laranja da tela).
//   3. Meta de hoje (meta pequena aprovada em 28/12: 1 exercício).
//   4. Suas jornadas, com a Season atual e o percentual.
//   5. Fred explica e Games.
// Tudo vem dos mesmos dados do app atual (journey_progress e
// gamification), então nada muda para quem já usa o app.
// ════════════════════════════════════════════════════════════════

interface HomeScreenProps {
  user: UserSession;
  isGuest: boolean;
  duelBadge: number;
  onStartJourney: (journeyId: JourneyId, season: number, node: JourneyNode, kind: JourneyKind) => Promise<boolean>;
  onOpenJourney: () => void;
  onOpenPractice: () => void;
  onOpenFredExplains: () => void;
  onOpenGames: () => void;
}

const saudacao = (): string => {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
};

const primeiroNome = (u: UserSession): string =>
  ((u.userName || u.fullName || u.username || '').trim().split(/\s+/)[0]) || 'aluno';

const HomeScreen: React.FC<HomeScreenProps> = ({
  user, isGuest, duelBadge, onStartJourney, onOpenJourney, onOpenPractice, onOpenFredExplains, onOpenGames,
}) => {
  const [progress, setProgress] = useState<JourneyProgressDoc | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    let alive = true;
    api.getJourneyProgress(user.userId)
      .then(doc => { if (alive) { setProgress(doc); setLoaded(true); } })
      .catch(() => { if (alive) setLoaded(true); });
    return () => { alive = false; };
  }, [user.userId]);

  const skipped = useMemo(
    () => seasonsSkippedByPlacement(user.gamification.placementResults as any, (user.gamification as any).lastPlacementLevel),
    [user.gamification],
  );

  // Visão de cada jornada: Season atual, percentual e próximo exercício.
  const overviews = useMemo(() => JOURNEYS.map(j => {
    const ov = journeyOverview(j.id, progress, skipped);
    const seasonIdx = ov.next ? ov.next.season : Math.max(0, Math.min(SEASONS.length - 1, skipped));
    return { def: j, ov, seasonIdx, started: !!progress?.journeys?.[j.id] };
  }), [progress, skipped]);

  // A jornada "ativa" é a última que o aluno abriu; sem nenhuma, a Freedom.
  const activeId: JourneyId = progress?.activeJourney || 'freedom';
  const active = overviews.find(o => o.def.id === activeId) || overviews[0];
  const next = active.ov.next;
  const nextDone = next
    ? Object.keys(progress?.journeys?.[activeId]?.nodes?.[nodeKeyOf(next.season, next.node.index)]?.exercises || {}).length
    : 0;

  const g = user.gamification;
  const doneToday = getDailyUsage(g);
  const metaFeita = doneToday >= 1;

  const continuar = async () => {
    if (!next || starting) return;
    setStarting(true);
    const ok = await onStartJourney(activeId, next.season, next.node, next.kind);
    if (!ok) setStarting(false);
  };

  return (
    <main className="v2 v2-tela" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* 1. Saudação */}
      <header style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: '50%', background: '#3D5A80', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 18, overflow: 'hidden', flexShrink: 0 }}>
          {user.profilePhoto ? <img src={user.profilePhoto} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : primeiroNome(user).charAt(0).toUpperCase()}
        </span>
        <h1 className="v2-titulo" style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {saudacao()}, {primeiroNome(user)}
        </h1>
        <span className="v2-pilula" aria-label={`Ofensiva de ${g.streak || 0} dias`}><Flame size={18} color="#F7931E" fill="#F7931E" />{g.streak || 0}</span>
        <span className="v2-pilula" aria-label={`${(g.frBalance || 0).toFixed(2)} Freedom Coins`}><Coins size={18} color="#F2C14E" />{Math.floor(g.frBalance || 0)}</span>
      </header>

      {/* 2. Continue de onde parou */}
      {!isGuest && (
        next ? (
          <button type="button" onClick={continuar} disabled={starting}
            style={{ border: 0, borderRadius: 22, padding: 18, background: '#F7931E', color: '#1B1714', textAlign: 'left', font: 'inherit', cursor: 'pointer', boxShadow: '0 5px 0 #B8650A', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 14, fontWeight: 800, opacity: .8 }}>Continue de onde parou</span>
            <span style={{ fontSize: 22, fontWeight: 900, letterSpacing: '-0.02em', lineHeight: 1.15 }}>{next.node.grammarTopic}</span>
            <span style={{ fontSize: 14, fontWeight: 700 }}>
              {active.def.name.replace(' Journey', '')}, season {SEASONS[next.season]?.level}, {next.node.type === 'review' ? 'revisão' : `step ${next.node.stepNumber}`}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
              <span style={{ fontSize: 14, fontWeight: 700 }}>{nextDone} de {next.node.kinds.length} exercícios</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 40, padding: '0 16px', borderRadius: 999, background: '#1B1714', color: '#F5EFE8', fontWeight: 800, fontSize: 15 }}>
                <Play size={16} fill="#F5EFE8" />{starting ? 'Preparando…' : KIND_META[next.kind].label}
              </span>
            </span>
          </button>
        ) : loaded ? (
          <button type="button" onClick={onOpenJourney} className="v2-botao v2-botao--principal v2-botao--largo">Escolher uma jornada</button>
        ) : (
          <div aria-hidden="true" style={{ height: 150, borderRadius: 22, background: 'var(--superficie)' }} />
        )
      )}

      {/* 3. Meta de hoje */}
      {!isGuest && (
        <section className="v2-cartao" style={{ display: 'flex', alignItems: 'center', gap: 14 }} aria-label="Meta de hoje">
          <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: metaFeita ? 'var(--verde)' : 'var(--superficie-2)' }}>
            {metaFeita ? <Check size={22} color="#12322B" strokeWidth={3} /> : <Flame size={22} color="#A89D91" />}
          </span>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 16, fontWeight: 800 }}>Meta de hoje</div>
            <div className="v2-suave" style={{ fontSize: 14, fontWeight: 500, marginTop: 2 }}>
              {metaFeita ? 'Feita! Sua ofensiva está garantida hoje.' : 'Faça 1 exercício e você fecha o dia.'}
            </div>
          </div>
          {!metaFeita && <button type="button" className="v2-botao" style={{ height: 40, fontSize: 14 }} onClick={onOpenPractice}>Praticar</button>}
        </section>
      )}

      {/* 4. Suas jornadas */}
      {!isGuest && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <h2 className="v2-secao">Suas jornadas</h2>
            <button type="button" onClick={onOpenJourney} style={{ border: 0, background: 'none', color: 'var(--texto)', font: 'inherit', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>Ver todas</button>
          </div>
          <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 4, scrollSnapType: 'x mandatory' }}>
            {overviews.map(({ def, ov, seasonIdx, started }) => (
              <button key={def.id} type="button" onClick={onOpenJourney}
                style={{ flex: '0 0 140px', scrollSnapAlign: 'start', border: 0, borderRadius: 18, padding: 14, background: 'var(--superficie)', color: 'var(--texto)', textAlign: 'left', font: 'inherit', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span aria-hidden="true" style={{ fontSize: 28 }}>{def.emoji}</span>
                <span style={{ fontSize: 16, fontWeight: 800 }}>{def.name.replace(' Journey', '')}</span>
                <span className="v2-suave" style={{ fontSize: 13, fontWeight: 600 }}>
                  {started ? `Season ${SEASONS[seasonIdx]?.level}` : 'Não começou'}
                </span>
                <span aria-hidden="true" style={{ height: 6, borderRadius: 3, background: 'var(--superficie-2)', marginTop: 4 }}>
                  <span style={{ display: 'block', height: 6, borderRadius: 3, width: `${ov.overall}%`, background: 'var(--verde)' }} />
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 5. Fred explica e Games */}
      {!isGuest && (
        <section style={{ display: 'flex', flexDirection: 'column' }}>
          <button type="button" className="v2-linha-lista" onClick={onOpenFredExplains}>
            <img src="/fred/fred-professor.webp" alt="" style={{ width: 44, height: 44, borderRadius: 12, objectFit: 'cover', objectPosition: 'top', background: '#2F8F7F', flexShrink: 0 }} />
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>Fred explica</span>
              <span className="v2-suave" style={{ display: 'block', fontSize: 13, fontWeight: 500 }}>Gramática do A1 ao C1, na voz do Fred</span>
            </span>
            <ChevronRight size={20} color="#8F857A" />
          </button>
          <button type="button" className="v2-linha-lista" onClick={onOpenGames}>
            <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: 12, background: 'var(--superficie)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Swords size={22} color="#F5EFE8" />
            </span>
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>Games</span>
              <span className="v2-suave" style={{ display: 'block', fontSize: 13, fontWeight: 500 }}>
                {duelBadge > 0 ? `${duelBadge} ${duelBadge === 1 ? 'duelo esperando' : 'duelos esperando'} a sua vez` : 'Duelo da Roleta, Quiz Party e Draw It!'}
              </span>
            </span>
            <ChevronRight size={20} color="#8F857A" />
          </button>
        </section>
      )}

      {isGuest && (
        <section className="v2-cartao" style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          <GraduationCap size={28} color="#F2C14E" />
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.45, fontWeight: 500 }}>
            Exercícios, jornadas e jogos são exclusivos para alunos Freedom. Seu perfil e os desafios do ano continuam aqui.
          </p>
        </section>
      )}
    </main>
  );
};

export default HomeScreen;
