import React, { useEffect, useMemo, useState } from 'react';
import { Flame, Coins, ChevronRight, Play, GraduationCap, Check, X, CalendarDays } from 'lucide-react';
import { UserSession } from '../types';
import { api } from '../services/api';
import { getDailyUsage } from '../dailyLimit';
import { INSTA_META as META_DIA } from '../services/instaApi';
import RankingCard from './RankingCard';
import {
  JOURNEYS, JourneyId, JourneyKind, JourneyNode, JourneyProgressDoc, SEASONS, KIND_META,
  journeyOverview, seasonsSkippedByPlacement, nodeKeyOf,
} from '../journeys';
import FreedomIcon from './FreedomIcon';
import AvisoMoedas from './AvisoMoedas';
import PedidosDeAcesso from './PedidosDeAcesso';
import { useMinhasAulas, nodeDaAula, exercicioDoStep, quandoEhAAula, stepAnterior } from './aulas';

// ════════════════════════════════════════════════════════════════
// Início da v2 (tela "Palco" aprovada em 17/12).
// O que mostra, de cima para baixo:
//   1. Saudação + ofensiva + saldo de Freedom Coins.
//   2. "Continue de onde parou": o próximo exercício da jornada que
//      o aluno estava fazendo (o único botão laranja da tela).
//      Aluno ligado à turma (Freedom Gestão) com aviso novo do professor:
//      o cartão laranja vira "Para a aula de ter, 05/01: Step 3" e o
//      "continue de onde parou" desce para uma linha logo abaixo. Visto o
//      aviso, o cartão volta a ser o "continue" e o aviso fica num cartão
//      menor embaixo dele. Step da aula completo: "Pronto para a aula".
//   3. Meta de hoje: 3 exercícios concluídos (era 1 até 30/12). Feita, libera o card do Instagram.
//   4. Suas jornadas, com a Season atual e o percentual.
//   5. Games (duelos esperando a vez do aluno).
//   6. Ranking em pódio (29/12), com Semana, Mês e Ano.
// No computador (a partir de 1024 px) vira duas colunas: continuar e
// jornadas à esquerda; meta, Games e ranking à direita (theme.css).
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
  // Exercício que o aluno deixou pela metade (folha "Sair do
  // exercício?"): aparece no topo, com "Continuar".
  retomada?: { titulo: string; detalhe: string } | null;
  onRetomar?: () => void;
  // Meta do dia (3 exercícios concluídos, decisão de 30/12): com ela feita,
  // o cartão mostra o botão do card do Instagram.
  exerciciosHoje?: number;
  onOpenCard?: () => void;
  // Aulas da turma (Freedom Gestão + LPG): abre a tela "Minhas aulas".
  onOpenAulas?: () => void;
  // Só para o admin: pedidos de acesso no topo, com atalho para o painel.
  onOpenAdmin?: () => void;
}

// Foto de cada jornada (geradas no Gemini em 29/12, no lugar do Fred):
// dia a dia, reunião de trabalho, adolescentes e viagem.

// Tema do step em destaque (vocabulário) e o gramatical para a linha de
// baixo, como no balão do mapa. Revisão e step sem tema de vocabulário
// continuam com o tema gramatical no título.
const temaDoStep = (node: { vocabTheme?: string; grammarTopic?: string }) => node.vocabTheme || node.grammarTopic || '';
const gramaticaDoStep = (node: { type?: string; vocabTheme?: string; grammarTopic?: string }) =>
  node.type !== 'review' && node.vocabTheme && node.grammarTopic ? node.grammarTopic : '';

const FOTO_JORNADA: Record<JourneyId, string> = {
  freedom: '/v2/jornada-freedom.webp',
  business: '/v2/jornada-business.webp',
  young: '/v2/jornada-young.webp',
  traveler: '/v2/jornada-traveler.webp',
};

const saudacao = (): string => {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
};

const primeiroNome = (u: UserSession): string =>
  ((u.userName || u.fullName || u.username || '').trim().split(/\s+/)[0]) || 'aluno';

const HomeScreen: React.FC<HomeScreenProps> = ({
  user, isGuest, duelBadge, onStartJourney, onOpenJourney, onOpenPractice, onOpenFredExplains, onOpenGames, retomada, onRetomar,
  exerciciosHoje, onOpenCard, onOpenAulas, onOpenAdmin,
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
  // Concluídos hoje pelo histórico (o App conta); sem a contagem, usa os iniciados.
  const doneToday = exerciciosHoje ?? getDailyUsage(g);
  const metaFeita = doneToday >= META_DIA;

  const abrir = async (season: number, node: JourneyNode, kind: JourneyKind) => {
    if (starting) return;
    setStarting(true);
    const ok = await onStartJourney(activeId, season, node, kind);
    if (!ok) setStarting(false);
  };
  const continuar = () => { if (next) abrir(next.season, next.node, next.kind); };

  // ── Aviso do step para a próxima aula ──────────────────────────
  // Sem turma ligada, com erro de rede ou para o visitante, `aviso` fica
  // null e o Início segue como sempre (o pedido corre em paralelo).
  const { dados: aulas, marcarVisto } = useMinhasAulas(user.userId, !isGuest);
  const aviso = loaded && aulas?.ligado ? aulas.aviso : null;
  const nodeAula = aviso ? nodeDaAula(activeId, aviso.estudar) : null;
  const progDo = (season: number, node: JourneyNode) => progress?.journeys?.[activeId]?.nodes?.[nodeKeyOf(season, node.index)];
  const exAula = aviso && nodeAula ? exercicioDoStep(nodeAula, progDo(aviso.estudar.season, nodeAula)) : null;
  // Step da aula já feito: sugere revisar o step anterior, e não adiantar o
  // próximo (o professor ainda não deu esse conteúdo). `emSeguida` do
  // servidor continua chegando, só não é usado aqui.
  const anterior = aviso && exAula?.completo ? stepAnterior(activeId, aviso.estudar) : null;
  const exAnterior = anterior ? exercicioDoStep(anterior.node, progDo(anterior.season, anterior.node)) : null;
  const quando = aviso ? quandoEhAAula(aviso.proximaAula) : '';
  const mesmoStep = !!(aviso && nodeAula && next && next.season === aviso.estudar.season && next.node.index === nodeAula.index);
  // O cartão laranja é do aviso quando ele é novo, quando é o mesmo step
  // do "continue" (aí os dois viram um só) ou quando a jornada acabou.
  const heroDaAula = !!(aviso && nodeAula && exAula && !exAula.completo && (!aviso.visto || mesmoStep || !next));
  const cartaoDaAula = !!(aviso && nodeAula && exAula && !heroDaAula);

  const estudarAula = () => {
    if (!aviso || !nodeAula || !exAula) return;
    marcarVisto(aviso.id);
    abrir(aviso.estudar.season, nodeAula, exAula.kind);
  };
  const revisar = () => {
    if (!aviso || !anterior || !exAnterior) return;
    marcarVisto(aviso.id);
    abrir(anterior.season, anterior.node, exAnterior.kind);
  };
  const dispensar = () => { if (aviso) marcarVisto(aviso.id); };
  const jornadaCurta = active.def.name.replace(' Journey', '');

  return (
    <main className="v2 v2-tela v2-inicio">
      {/* 1. Saudação (no computador a foto fica no menu lateral) */}
      <header style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 44 }}>
        <span aria-hidden="true" className="v2-inicio__foto-topo" style={{ width: 44, height: 44, borderRadius: '50%', background: '#3D5A80', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 18, overflow: 'hidden', flexShrink: 0 }}>
          {user.profilePhoto ? <img src={user.profilePhoto} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : primeiroNome(user).charAt(0).toUpperCase()}
        </span>
        <h1 className="v2-titulo" style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {saudacao()}, {primeiroNome(user)}
        </h1>
        <span className="v2-pilula" aria-label={`Ofensiva de ${g.streak || 0} dias`}><FreedomIcon nome="tocha" tamanho={26} style={{ margin: "-3px -2px" }} />{g.streak || 0}</span>
        <span className="v2-pilula" aria-label={`${(g.frBalance || 0).toFixed(2)} Freedom Coins`}><FreedomIcon nome="moeda" tamanho={20} />{Math.floor(g.frBalance || 0)}</span>
      </header>

      {onOpenAdmin && <PedidosDeAcesso onOpenPanel={onOpenAdmin} />}
      {!isGuest && <AvisoMoedas />}

      {isGuest ? (
        <section className="v2-cartao" style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          <GraduationCap size={28} color="#F2C14E" />
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.45, fontWeight: 500 }}>
            Exercícios, jornadas e jogos são exclusivos para alunos Freedom. Seu perfil e os desafios do ano continuam aqui.
          </p>
        </section>
      ) : (
        <div className="v2-inicio__grade">
          <div className="v2-inicio__col">
            {retomada && onRetomar && (
              <button type="button" className="v2-retomar" onClick={onRetomar}>
                <span className="v2-retomar__play" aria-hidden="true"><Play size={22} fill="currentColor" /></span>
                <span style={{ minWidth: 0 }}>
                  <span className="v2-retomar__rotulo">Exercício pela metade</span>
                  <span className="v2-retomar__titulo">{retomada.titulo}</span>
                  <span className="v2-retomar__sub">{retomada.detalhe}</span>
                </span>
              </button>
            )}
            {/* 2. Continue de onde parou (ou o aviso da aula, quando é novo) */}
            <div className="v2-inicio__hero">
              {heroDaAula && aviso && nodeAula && exAula ? (
                <>
                  <section aria-label={`Para a ${quando}: estude o Step ${aviso.estudar.step}, ${aviso.estudar.tema}`}
                    className={`v2-hero v2-hero--aula${aviso.visto ? '' : ' v2-hero--novo'}`}>
                    <img src="/fred/fred-professor.webp" alt="" className="v2-hero__fred" />
                    {!aviso.visto && (
                      <button type="button" className="v2-hero__fechar" onClick={dispensar} aria-label="Dispensar o aviso da aula">
                        <X size={18} strokeWidth={2.6} />
                      </button>
                    )}
                    <div className="v2-hero__texto">
                      <p className="v2-hero__linha v2-hero__linha--aula">
                        {!aviso.visto && <span className="v2-hero__novo">Novo</span>}
                        <span>Para a {quando}</span>
                      </p>
                      <h2 className="v2-hero__titulo">{aviso.estudar.tema}</h2>
                      <p className="v2-hero__linha">Estude o step {aviso.estudar.step} da jornada {jornadaCurta}, season {aviso.estudar.nivel}</p>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 12 }}>
                        <button type="button" onClick={estudarAula} disabled={starting} className="v2-hero__play"
                          aria-label={`Estudar para a aula: ${KIND_META[exAula.kind].label}`}
                          style={{ borderRadius: '50%', border: 0, background: '#1B1714', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, cursor: 'pointer' }}>
                          {starting ? <span style={{ width: 20, height: 20, borderRadius: '50%', border: '3px solid #F7931E', borderTopColor: 'transparent', animation: 'spin 1s linear infinite' }} /> : <Play size={22} color="#F7931E" fill="#F7931E" />}
                        </button>
                        <div className="v2-hero__barra" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div aria-hidden="true" style={{ height: 7, borderRadius: 4, background: 'rgba(27,23,20,.22)' }}>
                            <div style={{ width: `${Math.round(exAula.feitos / Math.max(1, nodeAula.kinds.length) * 100)}%`, height: 7, borderRadius: 4, background: '#1B1714' }} />
                          </div>
                          <span style={{ fontSize: 14, fontWeight: 700 }}>{exAula.feitos} de {nodeAula.kinds.length} exercícios</span>
                        </div>
                      </div>
                    </div>
                  </section>
                  {/* O "continue de onde parou" não some: vira uma linha, sem competir com o botão laranja. */}
                  {next && !mesmoStep && (
                    <button type="button" className="v2-inicio__outro" onClick={continuar} disabled={starting}>
                      <span><span className="v2-suave">Ou continue de onde parou: </span><strong lang={next.node.vocabTheme ? 'en' : undefined}>{temaDoStep(next.node)}</strong></span>
                      <ChevronRight size={18} color="#8F857A" />
                    </button>
                  )}
                </>
              ) : next ? (
                <section aria-label="Continue de onde parou" className="v2-hero">
                  <img src="/fred/fred-professor.webp" alt="" className="v2-hero__fred" />
                  <div className="v2-hero__texto">
                    <p className="v2-hero__linha">{mesmoStep && aviso ? `Para a ${quando}` : 'Continue de onde parou'}</p>
                    {/* Decisão do Matheus (02/01): igual ao balão do mapa, o tema de
                        vocabulário vem em destaque e o gramatical fica na linha de baixo. */}
                    <h2 className="v2-hero__titulo" lang={next.node.vocabTheme ? 'en' : undefined}>{temaDoStep(next.node)}</h2>
                    <p className="v2-hero__linha">
                      {gramaticaDoStep(next.node) && <>{gramaticaDoStep(next.node)}<br /></>}
                      {active.def.name.replace(' Journey', '')}, season {SEASONS[next.season]?.level}, {next.node.type === 'review' ? 'revisão' : `step ${next.node.stepNumber}`}
                    </p>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 12 }}>
                      <button type="button" onClick={continuar} disabled={starting} className="v2-hero__play"
                        aria-label={`Continuar: ${KIND_META[next.kind].label}`}
                        style={{ borderRadius: '50%', border: 0, background: '#1B1714', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, cursor: 'pointer' }}>
                        {starting ? <span style={{ width: 20, height: 20, borderRadius: '50%', border: '3px solid #F7931E', borderTopColor: 'transparent', animation: 'spin 1s linear infinite' }} /> : <Play size={22} color="#F7931E" fill="#F7931E" />}
                      </button>
                      <div className="v2-hero__barra" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div aria-hidden="true" style={{ height: 7, borderRadius: 4, background: 'rgba(27,23,20,.22)' }}>
                          <div style={{ width: `${Math.round(nextDone / Math.max(1, next.node.kinds.length) * 100)}%`, height: 7, borderRadius: 4, background: '#1B1714' }} />
                        </div>
                        <span style={{ fontSize: 14, fontWeight: 700 }}>{nextDone} de {next.node.kinds.length} exercícios</span>
                      </div>
                    </div>
                  </div>
                </section>
              ) : loaded ? (
                <button type="button" onClick={onOpenJourney} className="v2-botao v2-botao--principal v2-botao--largo">Escolher uma jornada</button>
              ) : (
                <div aria-hidden="true" className="v2-hero" style={{ background: 'var(--superficie)' }} />
              )}
            </div>

            {/* Aviso da aula já visto, ou step da aula completo: cartão menor */}
            {cartaoDaAula && aviso && nodeAula && exAula && (
              <section className={`v2-cartao v2-aula-aviso${!aviso.visto ? ' v2-aula-aviso--novo' : ''}${exAula.completo ? ' v2-aula-aviso--pronto' : ''}${!aviso.visto || exAula.completo ? ' v2-aula-aviso--empilhado' : ''}`} aria-label="Aviso da próxima aula">
                <span aria-hidden="true" className="v2-aula-aviso__icone">
                  {exAula.completo ? <Check size={22} strokeWidth={3} /> : <CalendarDays size={22} />}
                </span>
                <div className="v2-aula-aviso__texto">
                  {!aviso.visto && <span className="v2-aula-aviso__novo">Novo</span>}
                  <p className="v2-aula-aviso__titulo">{exAula.completo ? `Pronto para a ${quando}` : `Para a ${quando}`}</p>
                  <p className="v2-aula-aviso__sub">
                    {exAula.completo
                      ? `Você fez os ${nodeAula.kinds.length} exercícios do step ${aviso.estudar.step}, ${aviso.estudar.tema}.`
                      : `Step ${aviso.estudar.step}, ${aviso.estudar.tema}: ${exAula.feitos} de ${nodeAula.kinds.length} exercícios`}
                  </p>
                  {exAula.completo && anterior && (
                    <p className="v2-aula-aviso__sub">
                      Quer revisar o conteúdo anterior? Step {anterior.node.stepNumber}{anterior.season !== aviso.estudar.season ? ` da season ${anterior.nivel}` : ''}, {temaDoStep(anterior.node)}
                    </p>
                  )}
                </div>
                <div className="v2-aula-aviso__acoes">
                  {!exAula.completo && (
                    <button type="button" className="v2-botao" onClick={estudarAula} disabled={starting}>Estudar</button>
                  )}
                  {exAula.completo && anterior && (
                    <button type="button" className="v2-botao" onClick={revisar} disabled={starting}>Revisar</button>
                  )}
                  {!aviso.visto && (
                    <button type="button" className="v2-redondo v2-aula-aviso__fechar" onClick={dispensar} aria-label="Dispensar o aviso da aula"><X size={18} /></button>
                  )}
                </div>
              </section>
            )}

            {/* 4. Suas jornadas */}
            <section className="v2-inicio__jornadas" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                <h2 className="v2-secao">Suas jornadas</h2>
                <button type="button" onClick={onOpenJourney} style={{ border: 0, background: 'none', color: 'var(--texto)', font: 'inherit', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>Ver todas</button>
              </div>
              <div className="v2-jornadas">
                {overviews.map(({ def, ov, seasonIdx, started }) => (
                  <button key={def.id} type="button" onClick={onOpenJourney} className="v2-jornada"
                    aria-label={`${def.name}: ${started ? `season ${SEASONS[seasonIdx]?.level}, ${ov.overall}% concluído` : 'não começou'}`}>
                    <span aria-hidden="true" className="v2-jornada__foto">
                      <img src={FOTO_JORNADA[def.id]} alt="" loading="lazy" />
                    </span>
                    <span>
                      <span className="v2-jornada__nome">{def.name.replace(' Journey', '')}</span>
                      <span className="v2-suave v2-jornada__sub">{started ? `Season ${SEASONS[seasonIdx]?.level}` : 'Não começou'}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          </div>

          <div className="v2-inicio__col v2-inicio__col--lado">
            {/* 3. Meta de hoje */}
            <section className="v2-cartao v2-inicio__meta" style={{ display: 'flex', alignItems: 'center', gap: 14 }} aria-label="Meta de hoje">
              <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: metaFeita ? 'var(--verde)' : 'var(--superficie-2)' }}>
                {metaFeita ? <Check size={22} color="#12322B" strokeWidth={3} /> : <Flame size={22} color="#A89D91" />}
              </span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 16, fontWeight: 800 }}>Meta de hoje</div>
                <div className="v2-suave" style={{ fontSize: 14, fontWeight: 500, marginTop: 2 }}>
                  {metaFeita
                    ? `Feita! Seu card do dia está liberado: poste no Instagram e ganhe bônus.`
                    : `${doneToday} de ${META_DIA} exercícios. Feita a meta, você libera o card do dia.`}
                </div>
                {!metaFeita && (
                  <div aria-hidden="true" style={{ height: 6, borderRadius: 3, background: 'var(--superficie-2)', marginTop: 8 }}>
                    <div style={{ width: `${Math.round(doneToday / META_DIA * 100)}%`, height: 6, borderRadius: 3, background: 'var(--verde)' }} />
                  </div>
                )}
              </div>
              {metaFeita
                ? onOpenCard && <button type="button" className="v2-botao v2-botao--principal" style={{ height: 40, fontSize: 14 }} onClick={onOpenCard}>Ver card</button>
                : <button type="button" className="v2-botao" style={{ height: 40, fontSize: 14 }} onClick={onOpenPractice}>Praticar</button>}
            </section>

            {/* Minhas aulas: só para quem já tem a conta ligada à turma */}
            {aulas?.ligado && onOpenAulas && (
              <button type="button" className="v2-cartao v2-inicio__aulas" onClick={onOpenAulas}>
                <span aria-hidden="true" className="v2-inicio__aulas-icone"><FreedomIcon nome="livro" tamanho={30} /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 15, fontWeight: 800 }}>Minhas aulas</span>
                  <span className="v2-suave" style={{ display: 'block', fontSize: 13, fontWeight: 500 }}>
                    {/* Nível da turma, e não a frequência: um número baixo aqui, toda vez que o
                        aluno abre o app, desanima justamente quem mais precisa voltar. */}
                    {aulas.turma
                      ? [aulas.turma.nome, aulas.turma.nivel && `nível ${aulas.turma.nivel}`].filter(Boolean).join(', ')
                      : 'Homework, recados e materiais das aulas'}
                  </span>
                </span>
                <ChevronRight size={20} color="#8F857A" />
              </button>
            )}

            {/* 5. Games */}
            <section className="v2-inicio__games" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h2 className="v2-secao">Games</h2>
              <button type="button" className="v2-cartao" onClick={onOpenGames}
                style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', border: 0, color: 'var(--texto)', textAlign: 'left', font: 'inherit', cursor: 'pointer' }}>
                <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: 12, background: 'var(--superficie-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <FreedomIcon nome="espadas" tamanho={30} />
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 15, fontWeight: 800 }}>
                    {duelBadge > 0 ? `${duelBadge} ${duelBadge === 1 ? 'duelo esperando' : 'duelos esperando'} você` : 'Desafie um colega'}
                  </span>
                  <span className="v2-suave" style={{ display: 'block', fontSize: 13, fontWeight: 500 }}>Duelo da Roleta, Quiz Party e Draw It!</span>
                </span>
                <ChevronRight size={20} color="#8F857A" />
              </button>
            </section>

            {/* 6. Ranking */}
            <div className="v2-inicio__ranking">
              <RankingCard user={user} />
            </div>
          </div>
        </div>
      )}
    </main>
  );
};

export default HomeScreen;
