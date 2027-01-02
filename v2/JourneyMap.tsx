import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Star, Lock, Play, X, ChevronDown, ChevronRight, BookOpen, FileText, Headphones, PenLine, RotateCcw } from 'lucide-react';
import { Level, UserSession } from '../types';
import { api } from '../services/api';
import {
  JOURNEYS, JourneyId, JourneyKind, JourneyNode, JourneyProgressDoc, SEASONS, KIND_META, STEP_PASS_PCT,
  getJourney, journeyOverview, nodeKeyOf, seasonsSkippedByPlacement, starsFor,
} from '../journeys';
import { FredOrigin } from '../fredExplains';
import { MapaFundo, mapaDa } from './MapaSeason';
import FreedomIcon from './FreedomIcon';
import FredNoMapa from './FredNoMapa';

// ════════════════════════════════════════════════════════════════
// Jornada da v2 (telas "Jornada: mapa da Season" e "Jornada: step",
// 17/12, e a versão para computador de 28/12).
// • Topo: a jornada (foto + nome, toque para trocar) e a ofensiva.
// • As 5 Seasons numa fileira; embaixo, o caminho de Steps da Season.
// • O Step atual é o botão laranja grande: toque começa o próximo
//   exercício. Os outros Steps abrem o painel do Step (folha de baixo
//   no celular, coluna da direita no computador).
// As regras são as da v1 (journeys.ts): navegação livre, média de 60%
// para aprovar o Step, exercício pior refeito primeiro.
// ════════════════════════════════════════════════════════════════

interface JourneyMapProps {
  user: UserSession;
  onStartExercise: (journeyId: JourneyId, season: number, node: JourneyNode, kind: JourneyKind) => Promise<boolean> | void;
  onExplain?: (level: Level, topic: string, origin: FredOrigin) => void;
  // Aula de vocabulário do tema do Step (Fred explica: vocabulário).
  onExplainVocab?: (level: Level, theme: string, origin: FredOrigin) => void;
  reloadToken?: number;
  // O botão voltar do celular fecha a folha do Step / a troca de jornada.
  backOverride: React.MutableRefObject<(() => boolean) | null>;
}

const LS_JOURNEY_KEY = (uid: string) => `journey_active_${uid}`; // mesma chave da v1
const FOTO: Record<JourneyId, string> = {
  freedom: '/v2/jornada-freedom.webp', business: '/v2/jornada-business.webp',
  young: '/v2/jornada-young.webp', traveler: '/v2/jornada-traveler.webp',
};
const ICONE: Record<JourneyKind, React.ReactNode> = {
  grammar: <span style={{ fontSize: 14, fontWeight: 900 }}>Aa</span>,
  vocabulary: <BookOpen size={18} />, reading: <FileText size={18} />,
  listening: <Headphones size={18} />, writing: <PenLine size={18} />,
};
const NOME_KIND: Record<JourneyKind, string> = { grammar: 'Gramática', vocabulary: 'Vocabulário', reading: 'Leitura', listening: 'Listening', writing: 'Escrita' };
// Zigue-zague do caminho (deslocamento horizontal de cada Step, em px).
const ZIGUE = [0, 64, 96, 64, 0, -64, -96, -64];

const Estrelas: React.FC<{ n: number }> = ({ n }) => (
  <span aria-label={`${n} de 3 estrelas`} style={{ display: 'inline-flex', gap: 2 }}>
    {[1, 2, 3].map(i => <Star key={i} size={14} color={i <= n ? '#F2C14E' : '#4A3F35'} fill={i <= n ? '#F2C14E' : '#4A3F35'} />)}
  </span>
);

const JourneyMap: React.FC<JourneyMapProps> = ({ user, onStartExercise, onExplain, onExplainVocab, reloadToken = 0, backOverride }) => {
  const [progress, setProgress] = useState<JourneyProgressDoc | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [journeyId, setJourneyId] = useState<JourneyId | null>(null);
  const [escolhendo, setEscolhendo] = useState(false);
  const [seasonIdx, setSeasonIdx] = useState(0);
  const [aberto, setAberto] = useState<number | null>(null); // índice do nó com a folha aberta (celular)
  const [selecionado, setSelecionado] = useState<number | null>(null); // nó do painel (computador)
  const [comecando, setComecando] = useState<string | null>(null);
  const atualRef = useRef<HTMLButtonElement>(null);

  const skipped = useMemo(
    () => seasonsSkippedByPlacement(user.gamification.placementResults as any, (user.gamification as any).lastPlacementLevel),
    [user.gamification],
  );

  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    api.getJourneyProgress(user.userId).then(doc => {
      if (!vivo) return;
      setProgress(doc);
      let salvo: string | null = null;
      try { salvo = localStorage.getItem(LS_JOURNEY_KEY(user.userId)); } catch { /* sem armazenamento */ }
      const id = (salvo || doc?.activeJourney) as JourneyId | null;
      const valido = id && JOURNEYS.some(j => j.id === id) ? id : null;
      setJourneyId(valido);
      setEscolhendo(!valido);
      setCarregando(false);
    }).catch(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [user.userId, reloadToken]);

  const overview = useMemo(() => (journeyId ? journeyOverview(journeyId, progress, skipped) : null), [journeyId, progress, skipped]);

  // Abre na Season em que o aluno está.
  useEffect(() => {
    if (overview?.next) setSeasonIdx(overview.next.season);
    else if (journeyId) setSeasonIdx(Math.min(skipped, SEASONS.length - 1));
    setSelecionado(null);
  }, [journeyId, overview?.next?.season]); // eslint-disable-line react-hooks/exhaustive-deps

  // Rola até o Step atual quando a Season abre. Centraliza o item inteiro
  // (Fred em pé + Step): assim o Step anterior, de onde o Fred pula, também aparece.
  useEffect(() => {
    const t = setTimeout(() => {
      const alvo = atualRef.current?.closest('li') || atualRef.current;
      alvo?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
    }, 150);
    return () => clearTimeout(t);
  }, [seasonIdx, journeyId]);

  // Voltar do celular: fecha a folha ou a troca de jornada antes de sair da aba.
  useEffect(() => {
    if (aberto === null && !(escolhendo && journeyId)) return;
    backOverride.current = () => {
      if (aberto !== null) { setAberto(null); return true; }
      if (escolhendo && journeyId) { setEscolhendo(false); return true; }
      return false;
    };
    return () => { backOverride.current = null; };
  }, [aberto, escolhendo, journeyId, backOverride]);

  const escolher = (id: JourneyId) => {
    try { localStorage.setItem(LS_JOURNEY_KEY(user.userId), id); } catch { /* sem armazenamento */ }
    setJourneyId(id); setEscolhendo(false); setAberto(null);
  };

  const comecar = async (season: number, node: JourneyNode, kind: JourneyKind) => {
    if (!journeyId || comecando) return;
    setComecando(`${node.index}:${kind}`);
    const ok = await onStartExercise(journeyId, season, node, kind);
    if (ok === false) setComecando(null);
  };

  if (carregando) {
    return (
      <main className="v2 v2-tela" aria-busy="true">
        <div aria-hidden="true" style={{ height: 44, width: 220, borderRadius: 12, background: 'var(--superficie)' }} />
        <div aria-hidden="true" style={{ height: 52, marginTop: 20, borderRadius: 14, background: 'var(--superficie)' }} />
        <p className="v2-suave" style={{ marginTop: 24, fontSize: 15 }}>Carregando sua jornada…</p>
      </main>
    );
  }

  // ── Escolha da jornada ───────────────────────────────────────
  if (escolhendo || !journeyId || !overview) {
    return (
      <main className="v2 v2-tela v2-trilha">
        <header style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          {journeyId && <button type="button" className="v2-redondo" aria-label="Fechar" onClick={() => setEscolhendo(false)}><X size={20} /></button>}
          <div>
            <h1 className="v2-titulo" style={{ fontSize: 28 }}>Escolha sua jornada</h1>
            <p className="v2-suave" style={{ margin: '6px 0 0', fontSize: 15, lineHeight: 1.5 }}>
              Todas seguem a mesma gramática da escola. Muda o assunto dos textos, áudios e palavras. Dá para trocar quando quiser.
            </p>
          </div>
        </header>
        <div className="v2-jornada__opcoes">
          {JOURNEYS.map(j => {
            const ov = journeyOverview(j.id, progress, skipped);
            const comecou = !!progress?.journeys?.[j.id];
            return (
              <button key={j.id} type="button" className="v2-jornada__opcao" aria-current={j.id === journeyId ? 'true' : undefined} onClick={() => escolher(j.id)}>
                <span className="v2-jornada__opcao-foto"><img src={FOTO[j.id]} alt="" /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontSize: 17, fontWeight: 800 }}>{j.name}</span>
                    {comecou && <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--laranja)' }}>{ov.overall}%</span>}
                  </span>
                  <span className="v2-suave" style={{ display: 'block', marginTop: 4, fontSize: 14, lineHeight: 1.45 }}>{j.description}</span>
                </span>
              </button>
            );
          })}
        </div>
      </main>
    );
  }

  const journey = getJourney(journeyId);
  const season = SEASONS[seasonIdx];
  const mapa = mapaDa(journeyId, seasonIdx);
  const st = overview.seasons[seasonIdx];
  const progNodes = progress?.journeys?.[journeyId]?.nodes || {};
  const next = overview.next;
  const steps = st.nodes.filter(n => n.node.type === 'step');
  const stepsFeitos = seasonIdx < skipped ? steps.length : steps.filter(n => n.passed).length;
  const idxAtual = seasonIdx >= skipped ? st.nodes.findIndex(n => n.state === 'current') : -1;
  const idxPainel = selecionado ?? (idxAtual >= 0 ? idxAtual : 0);

  // ── Painel do Step (folha no celular, coluna no computador) ──
  const painel = (i: number, folha: boolean) => {
    const ns = st.nodes[i];
    if (!ns) return null;
    const node = ns.node;
    const ex = progNodes[nodeKeyOf(seasonIdx, node.index)]?.exercises || {};
    const revisao = node.type === 'review';
    const proximo = next && next.season === seasonIdx && next.node.index === node.index ? next.kind : null;
    // Decisão do Matheus (02/01): igual ao balão, vocabulário em destaque e gramática embaixo.
    const titulo = revisao ? `Revisão ${node.stepNumber}` : (node.vocabTheme || node.grammarTopic);
    const subtitulo = !revisao && node.vocabTheme && node.grammarTopic ? node.grammarTopic : '';
    return (
      <div className="v2-step">
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p className="v2-suave" style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>{season.title}, {revisao ? `revisão ${node.stepNumber}` : `step ${node.stepNumber}`}</p>
            <h2 style={{ margin: '2px 0 0', fontSize: 24, lineHeight: 1.15, fontWeight: 900, letterSpacing: '-0.02em' }} lang={subtitulo ? 'en' : undefined}>{titulo}</h2>
            {subtitulo && <p className="v2-suave" style={{ margin: '3px 0 0', fontSize: 15, fontWeight: 600 }}>{subtitulo}</p>}
          </div>
          {folha && <button type="button" className="v2-redondo" aria-label="Fechar" onClick={() => setAberto(null)}><X size={20} /></button>}
        </div>
        <p className="v2-suave" style={{ margin: '8px 0 0', fontSize: 14, lineHeight: 1.5 }}>
          {revisao
            ? `Um quiz com ${node.grammarTopics.join(', ')}. Serve para fixar antes de seguir e vale XP como qualquer exercício.`
            : ns.passed
              ? `Step aprovado, com média de ${ns.pct}%. Dá para refazer qualquer exercício para subir as estrelas.`
              : `Faça os ${node.kinds.length} exercícios com média de ${STEP_PASS_PCT}% ou mais para aprovar o step.`}
        </p>
        <ul className="v2-step__lista">
          {node.kinds.map((kind, k) => {
            const res = ex[kind];
            const prevDone = k === 0 || !!ex[node.kinds[k - 1]];
            const bloqueado = ns.state === 'locked' || (!prevDone && !ns.freeRoam);
            const eProximo = proximo === kind;
            const carregandoEste = comecando === `${node.index}:${kind}`;
            const nome = kind === 'vocabulary' ? `Vocabulário: ${node.vocabTheme}` : revisao ? 'Quiz de revisão' : NOME_KIND[kind];
            return (
              <li key={kind}>
                <button type="button" className={`v2-step__ex${eProximo ? ' v2-step__ex--proximo' : ''}`} disabled={bloqueado || !!comecando}
                  onClick={() => comecar(seasonIdx, node, kind)}
                  aria-label={`${nome}. ${res ? `${res.bestPct}% de acerto. Fazer de novo` : bloqueado ? 'Abre depois do anterior' : 'Começar'}`}>
                  <span aria-hidden="true" className="v2-step__icone" style={res ? { background: 'var(--verde-fundo)', color: 'var(--verde)' } : eProximo ? { background: 'var(--laranja)', color: 'var(--fundo)' } : undefined}>{ICONE[kind]}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 16, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{nome}</span>
                    <span className="v2-suave" style={{ display: 'block', fontSize: 13, fontWeight: 600 }}>
                      {res ? `${res.bestPct}% de acerto` : bloqueado ? 'Abre depois do anterior' : eProximo ? 'Próximo exercício' : 'Ainda não feito'}
                    </span>
                  </span>
                  {carregandoEste ? <span className="v2-girando" aria-hidden="true" />
                    : res ? <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Estrelas n={res.stars || starsFor(res.bestPct)} /><RotateCcw size={16} color="#8F857A" /></span>
                    : bloqueado ? <Lock size={16} color="#8F857A" />
                    : eProximo ? <span className="v2-step__comecar">Começar</span>
                    : <Play size={16} color="#F7931E" fill="#F7931E" />}
                </button>
              </li>
            );
          })}
        </ul>
        {onExplain && !revisao && (
          <button type="button" className="v2-linha-lista" style={{ marginTop: 6, borderBottom: 0 }}
            onClick={() => {
              const nextKind = node.kinds.find(k => !ex[k]) || node.kinds[0];
              onExplain(season.level, node.grammarTopic, {
                journeyId, season: seasonIdx, nodeIndex: node.index, nextKind,
                stepLabel: `${season.title} · Step ${node.stepNumber}`, nextLabel: KIND_META[nextKind].label,
              });
            }}>
            <img src="/fred/fred-perfil-rosto.webp" alt="" style={{ width: 44, height: 44, borderRadius: '50%', background: '#2F8F7F', objectFit: 'cover', flexShrink: 0 }} />
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontSize: 16, fontWeight: 800 }}>Revisar com o Fred</span>
              <span className="v2-suave" style={{ display: 'block', fontSize: 13, fontWeight: 500 }}>{node.grammarTopic}, explicado passo a passo</span>
            </span>
            <ChevronRight size={20} color="#8F857A" />
          </button>
        )}
        {onExplainVocab && !revisao && node.vocabTheme && (
          <button type="button" className="v2-linha-lista" style={{ borderBottom: 0 }}
            onClick={() => {
              const nextKind = node.kinds.find(k => !ex[k]) || node.kinds[0];
              onExplainVocab(season.level, node.vocabTheme, {
                journeyId, season: seasonIdx, nodeIndex: node.index, nextKind,
                stepLabel: `${season.title} · Step ${node.stepNumber}`, nextLabel: KIND_META[nextKind].label,
              });
            }}>
            <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--superficie-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><FreedomIcon nome="flashcards" tamanho={30} /></span>
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontSize: 16, fontWeight: 800 }}>Palavras do step</span>
              <span className="v2-suave" style={{ display: 'block', fontSize: 13, fontWeight: 500 }} lang="en">{node.vocabTheme}</span>
            </span>
            <ChevronRight size={20} color="#8F857A" />
          </button>
        )}
      </div>
    );
  };

  return (
    <main className="v2 v2-tela v2-trilha">
      <header style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <button type="button" className="v2-jornada__troca" onClick={() => setEscolhendo(true)} aria-label={`${journey.name}. Trocar de jornada`}>
          <span className="v2-jornada__mini"><img src={FOTO[journeyId]} alt="" /></span>
          <span style={{ fontSize: 19, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{journey.name}</span>
          <ChevronDown size={18} color="#A89D91" />
        </button>
        <span style={{ flex: 1 }} />
        <span className="v2-pilula" aria-label={`Ofensiva de ${user.gamification.streak || 0} dias`}><FreedomIcon nome="tocha" tamanho={26} style={{ margin: "-3px -2px" }} />{user.gamification.streak || 0}</span>
      </header>

      <ol className="v2-seasons" aria-label="Seasons">
        {SEASONS.map((s, i) => {
          const sst = overview.seasons[i];
          const feita = sst.passed || i < skipped;
          const atual = i === seasonIdx;
          return (
            <li key={s.index} style={{ display: 'contents' }}>
              {i > 0 && <span aria-hidden="true" className="v2-seasons__linha" style={{ background: overview.seasons[i - 1].passed || i - 1 < skipped ? 'var(--verde)' : 'var(--linha-forte)' }} />}
              <button type="button" className={`v2-seasons__item${atual ? ' v2-seasons__item--atual' : ''}${feita ? ' v2-seasons__item--feita' : ''}`}
                aria-current={atual ? 'step' : undefined} aria-label={`${s.title}, ${s.subtitle}, nível ${s.level}${feita ? ', concluída' : ''}`}
                onClick={() => { setSeasonIdx(i); setSelecionado(null); setAberto(null); }}>
                {feita && !atual ? <Check size={18} strokeWidth={3} /> : i + 1}
              </button>
            </li>
          );
        })}
      </ol>

      <div className="v2-jornada__grade">
        <div>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 900, letterSpacing: '-0.02em' }}>{season.title}: {season.subtitle}</h1>
          <p className="v2-suave" style={{ margin: '4px 0 0', fontSize: 15, fontWeight: 500 }}>
            Nível {season.level}. {seasonIdx < skipped ? 'Liberada pelo seu nivelamento: revise o que quiser.' : `Você concluiu ${stepsFeitos} de ${steps.length} steps.`}
          </p>

          {/* Mapa voxel da season atrás da trilha, de cada jornada (v2/MapaSeason.tsx). */}
          <div className={mapa ? 'v2-mapa-trilha' : undefined}>
          {mapa && <MapaFundo src={mapa} season={seasonIdx} />}
          <ol className="v2-caminho" aria-label={`Steps da ${season.title}`}>
            {st.nodes.map((ns, i) => {
              const node = ns.node;
              const revisao = node.type === 'review';
              // Season liberada pelo nivelamento é revisão livre: nenhum Step fica "atual".
              const atual = ns.state === 'current' && seasonIdx >= skipped;
              const feito = ns.passed || seasonIdx < skipped;
              const bloqueado = ns.state === 'locked';
              const x = ZIGUE[i % ZIGUE.length];
              const feitos = ns.doneKinds.length;
              const rotulo = `${revisao ? `Revisão ${node.stepNumber}` : `Step ${node.stepNumber}, ${node.vocabTheme || node.grammarTopic}`}. ${feito ? 'Aprovado' : bloqueado ? 'Bloqueado' : `${feitos} de ${node.kinds.length} feitos`}`;
              const selecionadoAgora = i === idxPainel;
              return (
                <li key={ns.key} className={`v2-caminho__item${atual ? ' v2-caminho__item--fred' : ''}`} style={{ transform: `translateX(${x}px)` }}>
                  {atual && (
                    // Fred de corpo inteiro em cima do Step atual, com o balão saindo da boca (v2/FredNoMapa.tsx).
                    <FredNoMapa chave={`v2:fredStep:${user.userId}:${journeyId}:${seasonIdx}`} indice={i} onAbrir={() => { setSelecionado(i); setAberto(i); }}>
                      <span style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#5A4E43' }}>{revisao ? `Revisão ${node.stepNumber}` : `Step ${node.stepNumber}`}, {feitos} de {node.kinds.length} feitos</span>
                      {/* Decisão do Matheus (30/12): o balão destaca o tema de vocabulário do step; o tema gramatical vem embaixo, discreto. */}
                      <span style={{ display: 'block', fontSize: 15, fontWeight: 900 }} lang={revisao ? undefined : 'en'}>{revisao ? 'Revisão' : (node.vocabTheme || node.grammarTopic)}</span>
                      {!revisao && node.vocabTheme && node.grammarTopic && <span style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#5A4E43' }}>{node.grammarTopic}</span>}
                    </FredNoMapa>
                  )}
                  <button type="button" ref={atual ? atualRef : undefined} aria-label={atual && next ? `${rotulo}. Começar o próximo exercício` : rotulo}
                    className={`v2-no${atual ? ' v2-no--atual' : feito ? (revisao ? ' v2-no--revisao' : ' v2-no--feito') : bloqueado ? ' v2-no--bloqueado' : ''}${selecionadoAgora ? ' v2-no--selecionado' : ''}`}
                    disabled={bloqueado}
                    onClick={() => {
                      if (atual && next && next.season === seasonIdx && next.node.index === node.index) comecar(seasonIdx, node, next.kind);
                      else { setSelecionado(i); setAberto(i); }
                    }}>
                    {atual ? (comecando ? <span className="v2-girando v2-girando--escuro" aria-hidden="true" /> : <Play size={30} fill="#1B1714" color="#1B1714" />)
                      : feito ? (revisao ? <Star size={26} fill="#3A2A06" color="#3A2A06" /> : <Check size={28} strokeWidth={3.2} />)
                      : bloqueado ? <Lock size={22} />
                      : revisao ? <Star size={24} /> : <span style={{ fontSize: 20, fontWeight: 900 }}>{node.stepNumber}</span>}
                  </button>
                </li>
              );
            })}
          </ol>
          </div>
        </div>

        <aside className="v2-jornada__painel" aria-label="Painel do step">
          {painel(idxPainel, false)}
        </aside>
      </div>

      {aberto !== null && (
        <div className="v2-folha" role="dialog" aria-modal="true" aria-label="Step" onClick={() => setAberto(null)}>
          <div className="v2-folha__caixa" onClick={e => e.stopPropagation()}>
            <span aria-hidden="true" className="v2-folha__alca" />
            {painel(aberto, true)}
          </div>
        </div>
      )}
    </main>
  );
};

export default JourneyMap;
