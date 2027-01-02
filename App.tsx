import React, { useState, useEffect, useCallback, useRef } from 'react';
import Header from './components/Header';
import QuizScreen from './components/QuizScreen';
import WritingScreen from './components/WritingScreen';
import ResultsScreen from './components/ResultsScreen';
import LoginScreen from './components/LoginScreen';
import AccessGateScreen from './components/AccessGateScreen';
import AdminMessageModal from './components/AdminMessageModal';
import StudyPlanSetup from './components/StudyPlanSetup';
import DashboardScreen from './components/DashboardScreen';
import GuideSelectionScreen from './components/GuideSelectionScreen';
import VisitanteScreen from './v2/VisitanteScreen';
import NovaPatente from './v2/NovaPatente';
import { MetaConcluida, MetaCumprida, PacoteExtra, TetoAtingido } from './v2/LimiteDoDia';
import CardDoDia from './v2/CardDoDia';
import { INSTA_META, INSTA_CHEIO, INSTA_ARROBA } from './services/instaApi';
import { PATENTES } from './v2/patentes';
import GuideChat from './components/GuideChat';
import PlacementTestScreen from './components/PlacementTestScreen';
import PlacementHubScreen from './components/PlacementHubScreen';
import PlacementSkillTestScreen from './components/PlacementSkillTestScreen';
import PlacementResultScreen from './components/PlacementResultScreen';
import MyActivitiesScreen from './components/MyActivitiesScreen';
import ProfileScreen from './components/ProfileScreen';
import AdminPanel from './components/AdminPanel';
import GamesScreen from './components/GamesScreen';
import { CartaoConvite, responderConviteLiga } from './components/challenges/LeagueSection';
import { Folha } from './components/challenges/ui';
import GameInviteBanner from './components/GameInviteBanner';
import { duelApi, duelsNeedingMe } from './services/duelApi';
import ChatScreen from './components/ChatScreen';
import RankingHistoryScreen from './components/RankingHistoryScreen';
import GapFillScreen from './components/GapFillScreen';
import FredExplainsScreen from './components/FredExplainsScreen';
import FredLessonScreen from './components/FredLessonScreen';
import ChristmasScreen from './components/christmas/ChristmasScreen';
import ChristmasShareScreen from './components/christmas/ChristmasShareScreen';
import ChristmasStoriesBanner from './components/christmas/ChristmasStoriesBanner';
import { christmasApi, ChristmasContext, XmasKind, XmasTheme, XMAS_KIND_META, CHRISTMAS_ACTIVE } from './services/christmasApi';
import { CatalogEntry, FredOrigin, findCatalogEntry, matchCatalogEntry } from './fredExplains';
import { deepShuffleQuestions } from './shuffleOptions';
import { loadFredDraft, leaveFredDraft } from './services/fredDraft';
import { FRED_CATALOG } from './fredExplains';
import { AppState, Level, Theme, VoiceGender, VoiceAccent, StudyPlan, ActivityRecord, UserSession, GeneratedContent, UserTier, UserChallenge, AccessType } from './types';
import { JourneyId, JourneyKind, JourneyNode, KIND_META, SEASONS, NextJourneyTarget, buildSeasonNodes, getNextJourneyTarget, seasonsSkippedByPlacement } from './journeys';
import { generateQuizContent } from './services/geminiService';
import { api } from './services/api';
import { AlertTriangle } from 'lucide-react';
import { ToastHost, showToast } from './components/Toast';
import { DAILY_LIMIT, EXTRA_DAILY_COST, getDailyUsage, getDailyAllowance, isDailyXpCapReached, todayKey } from './dailyLimit';
import { listenForActivity, msSinceLastActivity, pingActivity } from './services/activity';
import { saveDraft, loadDraft, updateDraftProgress, clearDraft, pauseDraft, resumeDraft, draftHasProgress, DraftScreen, ActivityDraft } from './services/activityDraft';
import SairExercicio from './v2/SairExercicio';
import { tracker } from './services/tracker';
import HomeScreen from './v2/HomeScreen';
import TabBar, { V2Tab } from './v2/TabBar';
import { definirAlunoContexto } from './services/contextos';
import SideNav from './v2/SideNav';
import PracticeScreen from './v2/PracticeScreen';
import JourneyMap from './v2/JourneyMap';
import ProfileHub from './v2/ProfileHub';
import MinhasAulasScreen from './v2/MinhasAulasScreen';
import VocabLessonScreen from './v2/vocab/VocabLessonScreen';
import { VocabEntry, vocabDoStep } from './vocab';
import { useBackButton } from './v2/useBackButton';

// Quantas versões diferentes de cada tópico o banco acumula antes de
// passar a reaproveitar em vez de gerar. Mais versões = menos repetição
// de texto e de personagem para o aluno; o custo é gerar algumas vezes
// a mais no começo da vida de cada tópico.
const ACTIVITY_VARIATIONS = 3;
// 60 minutos sem NENHUM sinal de vida (toque, rolagem, tecla, áudio,
// resposta de quiz) — ver services/activity.ts. Eram 15; alunos
// continuavam sendo derrubados no meio de uma aula do Fred (ler uma
// seção longa e pensar não gera evento), e o custo de ficar logado
// mais tempo é zero. Se um dia houver preocupação com computador
// compartilhado, o caminho é uma opção "não manter conectado" no
// login, não encurtar isto de novo.
const INACTIVITY_LIMIT = 60 * 60 * 1000;

// ── LIBERAÇÃO DE ACESSO ───────────────────────────────────────
// A antiga tela "Acesso Restrito" (palavra-chave) saiu. Agora:
//   • conta ANTIGA (sem o campo accessStatus) → entra livremente;
//   • conta NOVA → vê "Solicitar acesso" e espera o admin aprovar;
//   • conta BLOQUEADA/recusada → fica na tela de aviso.
const isAdminUser = (user: UserSession) => user.username.toLowerCase() === 'admin' || user.isAdmin === true;
const isApproved = (user: UserSession) => isAdminUser(user) || (user.accessStatus ?? 'approved') === 'approved';

// Tipo de acesso (completo x só desafios). Vale o que o admin gravou
// no documento; para contas antigas, que escolheram isso pela
// palavra-chave, continua valendo o que ficou salvo no navegador.
const withAccessType = (user: UserSession): UserSession => {
  if (user.accessType) return user;
  const stored = localStorage.getItem(`keyword_access_${user.userId}`);
  return { ...user, accessType: stored === AccessType.CHALLENGE_ONLY ? AccessType.CHALLENGE_ONLY : AccessType.FULL };
};

// Tela inicial de cada conta. Na v2 o aluno cai no Início novo
// ('home'). A conta "Não sou aluno" (só desafios) continua na tela
// antiga, que já trata o que ela pode e não pode ver.
const homeOf = (user: UserSession | null): AppState['status'] =>
  user && user.accessType === AccessType.CHALLENGE_ONLY && !isAdminUser(user) ? 'selection' : 'home';

const resolvePostLoginStatus = (user: UserSession): AppState['status'] => {
  if (!isApproved(user)) return 'access_gate';
  return user.guide ? homeOf(user) : 'guide_selection';
};

// ── RETOMADA DE EXERCÍCIO ─────────────────────────────────────
// Monta o pedaço de estado para onde o aluno vai ao entrar no app.
// Se o destino é a tela inicial e existe um rascunho válido (aba
// recarregada, queda por inatividade...), reabre o exercício no
// ponto em que parou, em vez de jogar o progresso fora.
const landingState = (user: UserSession): Partial<AppState> => {
  const status = resolvePostLoginStatus(user);
  if (status === 'access_gate') return { status };
  tracker.start(user);
  if (status !== 'selection' && status !== 'home') return { status };
  const draft = loadDraft(user.userId);
  // Rascunho "pausado" (o aluno saiu pela folha Sair do exercício):
  // não reabre sozinho; o Início mostra "Continuar o exercício".
  if (!draft || draft.paused) {
    // Sem exercício pendente: havia uma AULA do Fred em andamento?
    // Reabre a aula (a tela restaura seção e respostas pelo rascunho
    // dela) e, se veio da Journey, mantém a origem para o botão
    // "fazer o exercício do Step" continuar funcionando.
    const fred = loadFredDraft(user.userId);
    const entry = fred ? FRED_CATALOG.find(c => c.id === fred.lessonId) : undefined;
    if (fred && fred.active && entry) {
      tracker.event('ex_resume');
      return { status: 'fred_lesson', fredLesson: entry, fredOrigin: fred.origin ?? null };
    }
    return { status };
  }
  tracker.event('ex_resume');
  return estadoDoRascunho(draft);
};

// Estado do App que reabre um exercício salvo no ponto em que parou.
const estadoDoRascunho = (draft: ActivityDraft): Partial<AppState> => ({
  status: draft.screen, level: draft.level, theme: draft.theme, subTopic: draft.subTopic,
  content: draft.content, journeyContext: draft.journeyContext ?? null, christmasContext: draft.christmasContext ?? null,
  score: draft.progress.score || 0, resumeProgress: draft.progress,
});

// Texto da folha "Sair do exercício?" e do cartão do Início.
const resumoDoRascunho = (draft: ActivityDraft): { titulo: string; detalhe: string; pergunta: string } => {
  const total = draft.content.gapItems?.length || draft.content.questions?.length || 0;
  const i = Math.min((draft.progress.index || 0) + 1, Math.max(1, total));
  const pergunta = draft.screen === 'writing' ? 'Seu texto' : total ? `Você está na ${draft.screen === 'gapfill' ? 'frase' : 'pergunta'} ${i} de ${total}` : 'Seu progresso';
  const onde = draft.journeyContext ? 'Jornada · ' : '';
  return {
    titulo: `${String(draft.theme || 'Exercício')}${draft.level ? `, nível ${draft.level}` : ''}`,
    detalhe: onde + (draft.screen === 'writing' ? 'Seu texto está guardado' : total ? `${draft.screen === 'gapfill' ? 'Frase' : 'Pergunta'} ${i} de ${total}` : 'Progresso guardado'),
    pergunta,
  };
};

// Limites das patentes: v2/patentes.ts (a tela Nova patente usa a mesma lista).
const TIER_THRESHOLDS = PATENTES;

// Exercícios concluídos num dia (Praticar e Jornada), contados pelo histórico.
// Aulas, duelos, games e bônus não entram na meta.
const contarExerciciosDoDia = (hist: ActivityRecord[] | null | undefined, dia: string) =>
  (hist || []).filter(r => (r.type === 'quiz' || r.type === 'writing') && new Date(r.date).toISOString().slice(0, 10) === dia).length;

const App: React.FC = () => {
  const [state, setState] = useState<AppState>({
    status: 'loading',
    user: null,
    level: null,
    theme: null,
    subTopic: null,
    content: null,
    currentQuestionIndex: 0,
    score: 0,
    studyPlan: null,
    activityHistory: []
  });

  const [showDailyLimitModal, setShowDailyLimitModal] = useState(false);
  // Aviso "Máximo de XP do dia" (teto geral de 1.000 XP / FR$ 10).
  const [avisoTeto, setAvisoTeto] = useState(false);
  // Card do dia para o Instagram (abre por cima de tudo) e a folha da meta do dia (3º exercício).
  const [cardAberto, setCardAberto] = useState(false);
  const [metaAgora, setMetaAgora] = useState(false);
  // Modal do pacote extra de exercícios (+8 por FR$10) e trava da compra.
  const [showExtraModal, setShowExtraModal] = useState(false);
  const [buyingExtra, setBuyingExtra] = useState(false);
  const [pendingChallenge, setPendingChallenge] = useState<UserChallenge | null>(null);
  const [respondendoLiga, setRespondendoLiga] = useState(false);
  // Quantos duelos esperam uma ação do aluno (convite ou "sua vez").
  // Convite de jogo aceito pelo aviso: código a entrar ao abrir Games.
  const [gameJoin, setGameJoin] = useState<string | null>(null);
  // Vira a bolinha no botão Games da tela inicial.
  const [duelBadge, setDuelBadge] = useState(0);
  useEffect(() => {
    const u = state.user;
    if (!u || !isApproved(u)) { setDuelBadge(0); return; }
    let alive = true;
    duelApi.hub().then(r => { if (alive) setDuelBadge(duelsNeedingMe(r.duels, u.userId)); }).catch(() => { /* só um enfeite */ });
    return () => { alive = false; };
  }, [state.user?.userId]); // eslint-disable-line react-hooks/exhaustive-deps
  // Resultado que não conseguiu ser registrado (queda de internet no
  // fim do exercício): fica guardado para o botão "Tentar de novo".
  const pendingFinishRef = useRef<{ score: number; total: number } | null>(null);
  // Muda a cada exercício de trilha concluído: é o sinal para a
  // JourneyScreen reler o progresso no servidor ao voltar do exercício.
  const [journeyReload, setJourneyReload] = useState(0);
  // Mesmo papel para a tela do Christmas Challenge (reler corações e
  // dias depois de cada exercício) + aba que ela deve abrir.
  const [christmasReload, setChristmasReload] = useState(0);
  const [christmasTab, setChristmasTab] = useState<'challenge' | 'stories'>('challenge');
  // O "e agora?" calculado ao terminar um exercício da trilha: é o
  // que a tela de resultados usa para oferecer "Próximo exercício",
  // "Iniciar próximo Step" etc. sem obrigar a volta ao mapa.
  const [journeyNext, setJourneyNext] = useState<NextJourneyTarget | null>(null);

  // ── TRAVA ANTI-CLIQUE-DUPLO ───────────────────────────────────
  // useRef é síncrono: bloqueia instantaneamente, antes mesmo do
  // React re-renderizar a tela. Diferente do useState, que agenda
  // a atualização e deixa uma janela de tempo para cliques extras.
  const isStartingRef = useRef(false);

  const handleLogout = useCallback(async () => {
    // Libera a trava de início: o logout não recarrega a página, então
    // uma trava esquecida aqui deixaria o botão "Iniciar Prática"
    // permanentemente morto para o próximo login na mesma aba.
    isStartingRef.current = false;
    pendingFinishRef.current = null;
    localStorage.removeItem('freedom_postgres_session');
    // Grava o acesso ANTES de sair: depois do signOut o Firestore já
    // não aceita escrita deste aluno. (O rascunho do exercício NÃO é
    // apagado aqui, de propósito — é ele que permite a retomada.)
    await tracker.stop();
    await api.logout();
    setState(p => ({ ...p, user: null, status: 'login', studyPlan: null, activityHistory: [], content: null, resumeProgress: null, journeyContext: null }));
  }, []);

  // ── Restauração do login ──────────────────────────────────────
  // Antes, QUALQUER falha ao ler o perfil (uma oscilação de internet)
  // jogava o aluno na tela de login mesmo estando autenticado. Agora
  // são 3 tentativas com espera; se mesmo assim falhar, aparece uma
  // tela de erro com "Tentar de novo". Tela de login, só quando o
  // perfil realmente não existe.
  useEffect(() => {
    const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
    const unsubscribe = api.subscribeToAuthChanges(async (firebaseUser) => {
      if (!firebaseUser) { setState(prev => ({ ...prev, status: 'login', user: null })); return; }
      const waits = [1500, 3000];
      for (let attempt = 0; ; attempt++) {
        try {
          const profile = await api.getUserProfile(firebaseUser.uid);
          if (!profile) { setState(prev => ({ ...prev, status: 'login' })); return; }
          const user = withAccessType(profile);
          // Conta ainda não liberada: nem carrega plano/histórico.
          if (!isApproved(user)) { setState(prev => ({ ...prev, user, status: 'access_gate' })); return; }
          const [plan, history, challenges] = await Promise.all([
            api.getPlan(user.userId), api.getHistory(user.userId), api.getChallenges(),
          ]);
          const invite = challenges.find(c => c.status === 'active' && (c.pendingInvites || []).includes(user.userId));
          if (invite) setPendingChallenge(invite);
          setState(prev => ({ ...prev, user, studyPlan: plan, activityHistory: history, ...landingState(user) }));
          return;
        } catch (e) {
          if (attempt >= waits.length) {
            setState(prev => ({ ...prev, status: 'error', errorMessage: 'Não consegui carregar seu perfil — parece ser instabilidade na conexão. Seu progresso está salvo.', errorAction: 'reload' }));
            return;
          }
          await sleep(waits[attempt]);
        }
      }
    });
    return () => unsubscribe();
  }, []);

  // ── Logout por inatividade ────────────────────────────────────
  // 60 min (INACTIVITY_LIMIT) medindo AUSÊNCIA REAL: qualquer toque,
  // rolagem, digitação ou áudio tocando renova o prazo (ver
  // services/activity.ts). A checagem roda a cada 30s. O efeito
  // depende só de "tem alguém logado?" (!!state.user) — se dependesse
  // do objeto user, cada ganho de XP religaria tudo à toa.
  const isLoggedIn = !!state.user;
  useEffect(() => {
    if (!isLoggedIn) return;
    const stopListening = listenForActivity();
    const timer = setInterval(() => {
      if (msSinceLastActivity() >= INACTIVITY_LIMIT) {
        showToast('Sessão encerrada por 1 hora sem atividade. Se você estava num exercício ou numa aula do Fred, o progresso foi salvo: é só entrar de novo para continuar.', 'info', 9000);
        handleLogout();
      }
    }, 30_000);
    return () => { stopListening(); clearInterval(timer); };
  }, [isLoggedIn, handleLogout]);

  // Trocar de tela é sinal de vida e também o que alimenta o
  // relatório de "abas mais acessadas" do painel admin.
  useEffect(() => {
    pingActivity();
    if (state.user && state.status !== 'login' && state.status !== 'access_gate') tracker.screen(state.status);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status]);

  // ── Bloqueio em tempo real ────────────────────────────────────
  // Escuta o próprio documento: se o admin bloquear o aluno enquanto
  // ele está usando o app, a tela de aviso entra na hora.
  const watchedUserId = state.user && !isAdminUser(state.user) && state.status !== 'access_gate' ? state.user.userId : null;
  useEffect(() => {
    if (!watchedUserId) return;
    return api.subscribeToUser(watchedUserId, (fresh) => {
      if (!fresh) return;
      if (!isApproved(fresh)) {
        void tracker.stop();
        setState(p => p.user ? ({ ...p, user: { ...p.user, accessStatus: fresh.accessStatus, blockReason: fresh.blockReason }, status: 'access_gate', content: null }) : p);
        return;
      }
      // Recado novo do admin chega em tempo real. Só mexe no estado se
      // a lista mudou de verdade, para não redesenhar a tela à toa.
      setState(p => {
        if (!p.user) return p;
        const sig = (l?: { id: string; read: boolean }[]) => (l || []).map(n => `${n.id}${n.read ? 1 : 0}`).join(',');
        return sig(p.user.notifications) === sig(fresh.notifications) ? p : { ...p, user: { ...p.user, notifications: fresh.notifications } };
      });
    });
  }, [watchedUserId]);

  // Recados não lidos dos últimos 14 dias. O corte de data existe
  // porque os "parabéns" do ranking vêm sendo gravados há meses sem
  // nunca aparecerem — sem o corte, o aluno abriria o app e levaria
  // uma fila de avisos velhos de uma vez.
  const unreadMessages = (state.user?.notifications || [])
    .filter(n => !n.read && Date.now() - n.date < 14 * 24 * 60 * 60 * 1000)
    .sort((a, b) => a.date - b.date);

  const handleHome = useCallback(() => {
    if (state.user) {
      leaveFredDraft(state.user.userId);
      // Libera a trava ao voltar para a tela inicial
      isStartingRef.current = false;
      setState(prev => ({ ...prev, status: homeOf(prev.user), content: null, level: null, theme: null, subTopic: null, newTierReached: null, journeyContext: null, christmasContext: null, christmasLast: null, fredLesson: null, resumeProgress: null, errorAction: undefined }));
    }
  }, [state.user]);

  // ── Fred explica ──────────────────────────────────────────────
  // Abre o catálogo (opcionalmente já filtrado num nível) ou uma aula.
  const openFredCatalog = useCallback((level?: Level | null, tab: 'gramatica' | 'vocabulario' = 'gramatica') => {
    setState(p => { if (p.user) leaveFredDraft(p.user.userId); return { ...p, status: 'fred_explains', fredLesson: null, vocabLesson: null, fredInitialLevel: level ?? null, fredOrigin: null, fredTab: tab }; });
  }, []);
  // Fred explica: vocabulário. Da Journey vem com a origem (o fim oferece
  // o exercício do Step); do catálogo, sem origem.
  const openVocabLesson = useCallback((entry: VocabEntry, origin: FredOrigin | null = null) => {
    setState(p => ({ ...p, status: 'fred_vocab', vocabLesson: entry, fredOrigin: origin }));
  }, []);
  const openVocabForStep = useCallback((level: Level, theme: string, origin?: FredOrigin) => {
    const entry = vocabDoStep(level, theme);
    if (entry) openVocabLesson(entry, origin ?? null); else openFredCatalog(level, 'vocabulario');
  }, [openVocabLesson, openFredCatalog]);
  // origin: de onde o aluno veio. Só a Journey preenche; abrir pelo
  // catálogo (ou "próximo tema") limpa, para a aula não continuar
  // oferecendo o exercício de um Step que não tem mais a ver com ela.
  const openFredLesson = useCallback((entry: CatalogEntry, origin: FredOrigin | null = null) => {
    setState(p => ({ ...p, status: 'fred_lesson', fredLesson: entry, fredOrigin: origin }));
  }, []);
  // Vindo da Journey: o Step tem (nível, tópico) — se o tópico existir
  // no catálogo, abre a aula direto; se for um Review (3 tópicos
  // juntos), cai no catálogo filtrado no nível.
  const openFredForTopic = useCallback((level: Level, topic: string, origin?: FredOrigin) => {
    const entry = findCatalogEntry(level, topic);
    if (entry) openFredLesson(entry, origin ?? null); else openFredCatalog(level);
  }, [openFredLesson, openFredCatalog]);
  // Volta ao MAPA da trilha (com o progresso recarregado), não ao catálogo.
  const backToJourney = useCallback(() => {
    isStartingRef.current = false;
    setJourneyReload(n => n + 1);
    setState(p => { if (p.user) leaveFredDraft(p.user.userId); return { ...p, status: 'journey', fredLesson: null, fredOrigin: null }; });
  }, []);

  // ── Sair de um exercício ──────────────────────────────────────
  // Se o exercício veio da trilha, o destino natural é o MAPA da
  // trilha (com o progresso recarregado), não o menu principal —
  // devolver o aluno ao início a cada exercício quebraria o ritmo
  // que a Journey existe para criar.
  // guardar = true: saiu pela folha "Sair do exercício?" no meio do
  // exercício; o progresso fica guardado por 24 h (rascunho pausado) e
  // o Início oferece continuar. Sem guardar (fim do exercício, ou saiu
  // antes de responder qualquer coisa), o rascunho é apagado.
  const handleExitActivity = useCallback((guardar: boolean = false) => {
    isStartingRef.current = false;
    if (state.user) {
      // === true: quem passa a função direto num onClick manda o evento.
      if (guardar === true) pauseDraft(state.user.userId);
      else {
        if (state.status === 'quiz' || state.status === 'gapfill' || state.status === 'writing') tracker.event('ex_abandon');
        clearDraft(state.user.userId);
      }
    }
    if (state.christmasContext) {
      setChristmasReload(n => n + 1);
      setChristmasTab('challenge');
      setState(prev => ({ ...prev, status: 'christmas', content: null, christmasContext: null, christmasLast: null, newTierReached: null, resumeProgress: null }));
    } else if (state.journeyContext) {
      setJourneyReload(n => n + 1);
      setState(prev => ({ ...prev, status: 'journey', content: null, journeyContext: null, newTierReached: null, resumeProgress: null }));
    } else {
      handleHome();
    }
  }, [state.journeyContext, state.christmasContext, state.user, state.status, handleHome]);

  // ── Sair do exercício? / Continuar o exercício ───────────────
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  // X ou voltar do celular no meio do exercício: com algo respondido,
  // pergunta antes (folha Voltar-Exercicio do canvas); sem nada feito,
  // sai direto.
  const pedirSaida = useCallback(() => {
    if (!state.user) return;
    if (draftHasProgress(loadDraft(state.user.userId))) setConfirmarSaida(true);
    else handleExitActivity();
  }, [state.user, handleExitActivity]);
  const sairGuardando = useCallback(() => { setConfirmarSaida(false); handleExitActivity(true); }, [handleExitActivity]);
  const retomarRascunho = useCallback((): boolean => {
    if (!state.user) return false;
    const d = loadDraft(state.user.userId);
    if (!d) return false;
    resumeDraft(state.user.userId);
    tracker.event('ex_resume');
    isStartingRef.current = false;
    setState(p => ({ ...p, ...estadoDoRascunho(d), newTierReached: null }));
    return true;
  }, [state.user]);

  // Devolve TRUE quando o exercício realmente começou a ser preparado e
  // FALSE quando o pedido foi ignorado (trava, limite diário, sem aluno).
  // Quem chamou usa isso para destravar o próprio botão — sem esse
  // retorno, um pedido recusado deixaria a tela presa em "Gerando...".
  const handleStart = async (level: Level, theme: Theme, subTopic: string, voiceGender: VoiceGender = 'Female', voiceAccent: VoiceAccent = 'American'): Promise<boolean> => {
    if (!state.user) return false;

    // ── VERIFICAÇÃO DA TRAVA ──────────────────────────────────────
    // Se já está processando um clique anterior, ignora completamente.
    // isStartingRef.current é lido e escrito de forma síncrona,
    // então não existe janela de tempo para um segundo clique passar.
    if (isStartingRef.current) return false;
    isStartingRef.current = true;

    const today = new Date().toISOString().split('T')[0];
    const dailyCount = getDailyUsage(state.user.gamification);
    if (!state.user.gamification.isPro && dailyCount >= getDailyAllowance(state.user.gamification)) {
      // Em vez do popup do navegador: oferece o pacote extra de exercícios.
      tracker.event('limit_hit');
      setShowExtraModal(true);
      isStartingRef.current = false;
      return false;
    }

    setState(prev => ({ ...prev, status: 'loading', level, theme, subTopic, errorMessage: undefined, journeyContext: null, christmasContext: null, loadingMessage: undefined, resumeProgress: null }));
    try {
      // Só reaproveita do banco quando o tópico já tem ACTIVITY_VARIATIONS
      // versões diferentes. Até lá, gera uma nova a cada vez, para o
      // banco acumular variedade de textos e personagens.
      const cached = await api.getRandomActivityFromBank(level, theme, subTopic, ACTIVITY_VARIATIONS);
      let content: GeneratedContent;

      if (cached) {
        // Banco antigo: a IA deixava a certa quase sempre na "letra A".
        // Embaralhar aqui conserta todas as atividades já gravadas.
        content = deepShuffleQuestions(cached.content);
      } else {
        // Embaralha ANTES de gravar: o banco passa a nascer sem o vício.
        content = deepShuffleQuestions(await generateQuizContent(level, theme, subTopic, voiceGender, voiceAccent));
        await api.saveToActivityBank(level, theme, subTopic, content);
      }

      // ── CONTAGEM DO EXERCÍCIO ────────────────────────────────────
      // Conta AQUI, uma única vez, e só depois que o exercício ficou
      // pronto. Antes a soma acontecia na SelectionScreen, no clique,
      // fora desta trava — por isso cada clique repetido durante o
      // delay da IA virava um exercício a mais na cota do aluno.
      // Se a geração falhar (catch abaixo), nada é contado.
      const newCount = await api.incrementActivityCount(state.user.userId);

      // A atualização parte de prev.user (e não do state.user capturado
      // no clique). A geração leva dezenas de segundos; nesse intervalo
      // outra parte do app pode ter mexido no perfil, e usar a cópia
      // antiga desfaria essa mudança.
      const applyCount = (prev: AppState): UserSession | null => prev.user && ({
        ...prev.user,
        gamification: { ...prev.user.gamification, dailyActivitiesCount: newCount, lastActivityDate: today },
      });

      // Trava liberada aqui: a janela do clique repetido terminou (o
      // exercício está na tela). Manter travado impediria o aluno de
      // iniciar outra atividade pelo guia Fred/Frida sem voltar ao início.
      isStartingRef.current = false;

      // Rascunho para retomada + contagem no painel admin.
      const screen: DraftScreen = theme === Theme.Writing ? 'writing' : 'quiz';
      saveDraft(state.user.userId, { screen, level, theme, subTopic, content, journeyContext: null });
      tracker.event('ex_start');
      tracker.event(`ex_start_${theme}`);

      if (theme === Theme.Writing) setState(prev => ({ ...prev, user: applyCount(prev), status: 'writing', content, score: 0 }));
      else setState(prev => ({ ...prev, user: applyCount(prev), status: 'quiz', content, score: 0, currentQuestionIndex: 0 }));
      return true;
    } catch (error) {
      // Em caso de erro, libera a trava para o usuário poder tentar de novo
      isStartingRef.current = false;
      tracker.event('ex_generation_error');
      setState(prev => ({ ...prev, status: 'error', errorAction: undefined, errorMessage: error instanceof Error ? error.message : "Erro ao carregar atividade." }));
      return false;
    }
  };

  // ── Início de um exercício da JOURNEY TO FLUENCY ──────────────
  // Diferente do handleStart (prática livre), aqui o aluno não
  // escolhe nível/tema/tópico: eles vêm da posição na trilha. O
  // conteúdo é pedido à function journey-content, que devolve do
  // banco compartilhado quando já existe — só o primeiro aluno a
  // chegar em cada exercício gasta crédito de IA.
  const handleStartJourney = async (journeyId: JourneyId, season: number, node: JourneyNode, kind: JourneyKind): Promise<boolean> => {
    if (!state.user) return false;
    if (isStartingRef.current) return false;
    // Este mesmo exercício ficou pela metade? Reabre de onde parou, sem
    // gastar outra vez a cota do dia nem pedir conteúdo novo.
    const pendente = loadDraft(state.user.userId);
    const jc = pendente?.journeyContext;
    if (pendente && jc && jc.journeyId === journeyId && jc.season === season && jc.node === node.index && jc.kind === kind && draftHasProgress(pendente)) {
      return retomarRascunho();
    }
    isStartingRef.current = true;

    const today = new Date().toISOString().split('T')[0];
    const dailyCount = getDailyUsage(state.user.gamification);
    if (!state.user.gamification.isPro && dailyCount >= getDailyAllowance(state.user.gamification)) {
      // Em vez do popup do navegador: oferece o pacote extra de exercícios.
      tracker.event('limit_hit');
      setShowExtraModal(true);
      isStartingRef.current = false;
      return false;
    }

    const level = SEASONS[season].level;
    const theme = KIND_META[kind].theme;
    // O "tópico" que aparece na tela e no histórico: vocabulário usa o
    // tema de vocabulário; os demais usam o tópico gramatical do Step.
    const subTopic = kind === 'vocabulary' ? node.vocabTheme : node.grammarTopic;

    setState(prev => ({
      ...prev, status: 'loading', level, theme, subTopic, errorMessage: undefined,
      journeyContext: { journeyId, season, node: node.index, kind }, christmasContext: null,
      loadingMessage: 'Preparando seu exercício...', resumeProgress: null,
    }));

    try {
      // Embaralha as alternativas (cobre os exercícios já gravados no
      // journey_bank com a resposta sempre na "letra A").
      const content = deepShuffleQuestions((await api.getJourneyExercise(journeyId, season, node.index, kind)).content);
      const newCount = await api.incrementActivityCount(state.user.userId);
      const applyCount = (prev: AppState): UserSession | null => prev.user && ({
        ...prev.user,
        gamification: { ...prev.user.gamification, dailyActivitiesCount: newCount, lastActivityDate: today },
      });

      isStartingRef.current = false;

      // Escrita das Seasons 1 e 2 vem como lacunas (gapItems) e usa a
      // tela própria; das Seasons 3+ é texto livre na tela de escrita.
      const nextStatus: AppState['status'] =
        kind === 'writing' ? (content.gapItems?.length ? 'gapfill' : 'writing') : 'quiz';

      saveDraft(state.user.userId, { screen: nextStatus as DraftScreen, level, theme, subTopic, content, journeyContext: { journeyId, season, node: node.index, kind } });
      tracker.event('ex_start');
      tracker.event('ex_start_journey');

      setState(prev => ({
        ...prev, user: applyCount(prev), status: nextStatus, content,
        score: 0, currentQuestionIndex: 0, loadingMessage: undefined,
      }));
      return true;
    } catch (error) {
      isStartingRef.current = false;
      tracker.event('ex_generation_error');
      setState(prev => ({
        ...prev, status: 'error', errorAction: undefined, loadingMessage: undefined,
        errorMessage: error instanceof Error ? error.message : 'Não consegui preparar este exercício. Tente novamente.',
      }));
      return false;
    }
  };

  // ── Início de um exercício do CHRISTMAS CHALLENGE ─────────────
  // Não gasta a cota diária de 8 (o desafio é à parte). O conteúdo vem
  // da function christmas, que confere prazo e inscrição e devolve do
  // banco compartilhado — só o primeiro participante gera com a IA.
  // preview = admin conferindo um dia qualquer (não conta nada).
  const handleStartChristmas = async (day: number, slot: number, kind: XmasKind, preview?: { level: Level; theme: XmasTheme }): Promise<boolean> => {
    if (!state.user) return false;
    if (isStartingRef.current) return false;
    isStartingRef.current = true;
    const theme = KIND_META[kind].theme;
    setState(prev => ({ ...prev, status: 'loading', errorMessage: undefined, journeyContext: null, christmasContext: null, christmasLast: null, loadingMessage: 'Preparando seu exercício...', resumeProgress: null }));
    try {
      const { content: raw, meta } = await christmasApi.exercise(day, slot, preview);
      const content = deepShuffleQuestions(raw);
      const level = meta.level;
      const subTopic = meta.topic;
      const ctx: ChristmasContext = { day, slot, kind, preview: !!meta.preview };
      isStartingRef.current = false;
      const nextStatus: AppState['status'] = kind === 'writing' ? (content.gapItems?.length ? 'gapfill' : 'writing') : 'quiz';
      saveDraft(state.user.userId, { screen: nextStatus as DraftScreen, level, theme, subTopic, content, journeyContext: null, christmasContext: ctx });
      tracker.event('ex_start');
      tracker.event('ex_start_christmas');
      setState(prev => ({ ...prev, status: nextStatus, content, level, theme, subTopic, christmasContext: ctx, score: 0, currentQuestionIndex: 0, loadingMessage: undefined }));
      return true;
    } catch (error) {
      isStartingRef.current = false;
      tracker.event('ex_generation_error');
      showToast(error instanceof Error ? error.message : 'Não consegui preparar este exercício. Tente novamente.', 'error', 8000);
      setChristmasReload(n => n + 1);
      setState(prev => ({ ...prev, status: 'christmas', loadingMessage: undefined }));
      return false;
    }
  };

  const handleFinish = async (finalScore: number, total: number) => {
    if (!state.user) return;
    // Prévia do admin no Christmas Challenge: só mostra o resultado,
    // sem XP, histórico nem progresso.
    if (state.christmasContext?.preview) {
      clearDraft(state.user.userId);
      setState(prev => ({ ...prev, status: 'results', score: finalScore, lastXpGained: 0, lastFrGained: 0, lastWasRepeat: false, lastDailyCapped: false, christmasLast: null, resumeProgress: null }));
      return;
    }
    pendingFinishRef.current = { score: finalScore, total };
    setState(prev => ({ ...prev, status: 'loading' }));
    try {
      // O servidor calcula o XP, aplica "só na 1ª vez" e o teto diário,
      // e grava histórico + gamificação. Repetir a mesma atividade
      // (Refazer ou pela aba Histórico) volta com xpGained = 0.
      const { totalXp, xpGained, frGained, totalFr, isRepeat, dailyCapped, dailyXp, journeyProgressSaved, christmas: christmasResult } = await api.completeActivity({
        level: state.level!,
        theme: state.theme!,
        topic: state.subTopic!,
        // Escrita por lacunas é corrigida no navegador e chega aqui com
        // acertos/total, igual a um quiz — por isso vai como 'quiz'.
        type: state.theme === Theme.Writing && !state.content?.gapItems?.length ? 'writing' : 'quiz',
        score: finalScore,
        total,
        // Quando o exercício veio da trilha, o servidor também grava o
        // progresso do Step (melhor nota e estrelas).
        journey: state.journeyContext || undefined,
        christmas: state.christmasContext ? { day: state.christmasContext.day, slot: state.christmasContext.slot } : undefined,
      });
      // Registrado com sucesso: o rascunho cumpriu o papel dele.
      pendingFinishRef.current = null;
      clearDraft(state.user.userId);
      tracker.event('ex_finish');
      if (isRepeat) tracker.event('ex_repeat');

      let nextTarget: NextJourneyTarget | null = null;
      if (state.journeyContext) {
        setJourneyReload(n => n + 1);
        // O XP entrou, mas o progresso do Step não foi gravado. Se
        // ficarmos calados, o aluno volta ao mapa, vê o exercício ainda
        // "não iniciado" e refaz — gastando um exercício da cota dele
        // à toa. Melhor avisar na hora.
        if (journeyProgressSaved === false) {
          showToast('Seu XP foi registrado, mas não consegui salvar o progresso deste exercício na trilha. Se ele continuar como não feito, refaça-o (o XP já está garantido).', 'error', 10000);
        } else {
          // Relê o progresso (já com este exercício gravado pelo
          // servidor) e calcula a continuação natural para a tela de
          // resultados oferecer. Se a leitura falhar, nada quebra: a
          // tela apenas mostra os botões de sempre.
          try {
            const progressDoc = await api.getJourneyProgress(state.user.userId);
            const skipped = seasonsSkippedByPlacement(state.user.gamification.placementResults as any, state.user.gamification.lastPlacementLevel);
            nextTarget = getNextJourneyTarget(state.journeyContext.journeyId, state.journeyContext.season, state.journeyContext.node, progressDoc, skipped);
          } catch { /* segue sem sugestão */ }
        }
      }
      setJourneyNext(nextTarget);
      if (state.christmasContext && christmasResult && christmasResult.saved === false && christmasResult.reason !== 'ALREADY_DONE') {
        showToast(christmasResult.reason === 'DAY_CLOSED' ? 'O prazo deste dia terminou antes de você concluir — o XP entrou, mas o dia não foi contado no desafio.' : 'Seu XP foi registrado, mas não consegui marcar este exercício no desafio. Abra-o de novo pela tela do desafio e conclua.', 'error', 10000);
      }

      const calculateTier = (xp: number) => TIER_THRESHOLDS.find(t => xp >= t.min && xp <= t.max)?.tier || UserTier.Starter;
      const prevTier = calculateTier(state.user.gamification.xp);
      const newTier = calculateTier(totalXp);
      const leveledUp = newTier !== prevTier;

      const updatedHistory = await api.getHistory(state.user.userId);
      const today = new Date().toISOString().split('T')[0];
      // Meta do dia: o 3º exercício concluído hoje libera o card do Instagram.
      const feitosHojeDepois = contarExerciciosDoDia(updatedHistory, today);
      setMetaAgora(!state.christmasContext && feitosHojeDepois === INSTA_META && contarExerciciosDoDia(state.activityHistory, today) < INSTA_META);
      const newDailyXp = typeof dailyXp === 'number' ? dailyXp : (state.user.gamification.lastXpGainDate === today ? state.user.gamification.dailyXpEarned : 0) + xpGained;

      const updatedUser = {
        ...state.user,
        gamification: {
          ...state.user.gamification,
          xp: totalXp,
          frBalance: totalFr,
          dailyXpEarned: newDailyXp,
          lastXpGainDate: today
        }
      };

      setState(prev => ({
        ...prev, status: leveledUp ? 'level_up' : 'results', score: finalScore, activityHistory: updatedHistory,
        user: updatedUser, lastXpGained: xpGained, lastFrGained: frGained, newTierReached: leveledUp ? newTier : null,
        lastWasRepeat: isRepeat, lastDailyCapped: !!dailyCapped, resumeProgress: null, christmasLast: christmasResult ?? null
      }));

      // A contagem já foi somada quando o exercício abriu, então NÃO se
      // soma 1 de novo aqui: com o "+1" o modal de meta concluída
      // aparecia já no 7º de 8 exercícios, mandando o aluno embora com
      // um exercício ainda disponível.
      if (!state.christmasContext && !state.user.gamification.isPro && state.user.gamification.dailyActivitiesCount >= getDailyAllowance(state.user.gamification)) setShowDailyLimitModal(true);
    } catch (error) {
      // Falha de rede/servidor: mostra erro em vez de travar no "Loading",
      // e a tela de erro oferece "Tentar registrar de novo" (a nota
      // ficou guardada em pendingFinishRef; o exercício, no rascunho).
      setState(prev => ({ ...prev, status: 'error', errorAction: 'retry_finish', errorMessage: error instanceof Error ? error.message : 'Não consegui registrar sua atividade. Tente novamente.' }));
    }
  };

  // ── Botão "Próximo exercício" da tela de resultados ───────────
  // Reconstrói o nó da trilha a partir do alvo calculado e reaproveita
  // o handleStartJourney inteiro — trava de clique duplo, cota diária
  // (abre o modal do pacote extra se estourou) e banco compartilhado.
  // Devolve false quando o início foi recusado, para o botão destravar.
  const handleJourneyNext = async (): Promise<boolean> => {
    const target = journeyNext;
    const ctx = state.journeyContext;
    if (!target || !ctx || target.type === 'journey_end') return false;
    const node = buildSeasonNodes(ctx.journeyId, target.season)[target.nodeIndex];
    if (!node) return false;
    return handleStartJourney(ctx.journeyId, target.season, node, target.kind);
  };

  const handlePlacementFinish = async (level: Level) => {
    if (!state.user) return;
    const updatedUser = await api.savePlacementResult(state.user.userId, level);
    setState(p => ({ ...p, user: updatedUser, status: homeOf(p.user) }));
  };

  const handleUserUpdate = (updatedUser: UserSession) => { setState(p => ({ ...p, user: updatedUser })); };

  // ── Compra do pacote extra de exercícios (+8 hoje, FR$10) ─────
  // A transação na API é atômica: ou desconta e credita, ou não faz
  // nada (saldo insuficiente vira uma mensagem amigável no toast).
  const handleBuyExtraDaily = async () => {
    if (!state.user || buyingExtra) return;
    setBuyingExtra(true);
    try {
      const { user } = await api.purchaseExtraDaily(state.user.userId);
      setState(p => p.user ? ({ ...p, user: { ...p.user, gamification: user.gamification } }) : p);
      setShowExtraModal(false);
      setShowDailyLimitModal(false);
      tracker.event('extra_bought');
      showToast('Pacote comprado! Você ganhou +8 exercícios para hoje.', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Não consegui concluir a compra. Tente novamente.', 'error', 7000);
    }
    setBuyingExtra(false);
  };

  // Rótulo "Season 1 · Step 3 · Gramática" mostrado durante o
  // exercício e no resultado, para o aluno nunca perder a noção de
  // onde está dentro da trilha.
  // Tema do exercício atual que tem aula no "Fred explica" (para a tela
  // de resultados sugerir revisão quando a nota ficou baixa). Reviews da
  // trilha juntam 3 tópicos ("A + B + C") e não casam com o catálogo —
  // aí a sugestão simplesmente não aparece.
  const reviewEntry = state.level && state.theme === Theme.Grammar && state.subTopic
    ? matchCatalogEntry(state.level, state.subTopic)
    : undefined;

  const journeyLabel = state.journeyContext
    ? `${SEASONS[state.journeyContext.season].title} · ${KIND_META[state.journeyContext.kind].label}`
    : state.christmasContext
    ? `🎄 Christmas Challenge · Dia ${state.christmasContext.day} · ${XMAS_KIND_META[state.christmasContext.kind].label}${state.christmasContext.preview ? ' (prévia)' : ''}`
    : undefined;
  // Conta "Não sou aluno": só perfil e Christmas Challenge.
  const isGuest = !!state.user && !isAdminUser(state.user) && state.user.accessType === AccessType.CHALLENGE_ONLY;
  const openChristmas = (tab: 'challenge' | 'stories' = 'challenge') => { setChristmasTab(tab); setChristmasReload(n => n + 1); setState(p => ({ ...p, status: 'christmas', christmasShareDay: null })); };

  // ══════════════════════════════════════════════════════════════
  // V2: barra de abas e botão voltar
  // ══════════════════════════════════════════════════════════════
  // Cada aba aponta para uma tela. Enquanto as telas novas não ficam
  // prontas, Praticar, Jornada, Games e Perfil abrem as telas da v1
  // por dentro do visual novo.
  // "Minhas aulas" abre pelo Início e pelo Perfil: a barra marca a aba de
  // origem e o voltar leva de volta para ela.
  const origemAulas = useRef<'home' | 'profile'>('home');
  const abrirAulas = (de: 'home' | 'profile') => { origemAulas.current = de; setState(p => ({ ...p, status: 'minhas_aulas' })); };
  const TAB_OF: Partial<Record<AppState['status'], V2Tab>> = {
    home: 'inicio', selection: 'praticar', journey: 'jornada', challenges: 'games', profile: 'perfil',
    // Telas internas das abas: a barra continua na tela, marcando a aba de origem.
    placement_hub: 'praticar', my_activities: 'perfil', ranking_history: 'perfil', chat: 'perfil',
  };
  const activeTab: V2Tab | undefined = state.user && !isGuest
    ? (state.status === 'minhas_aulas' ? (origemAulas.current === 'profile' ? 'perfil' : 'inicio') : TAB_OF[state.status])
    : undefined;
  const goTab = useCallback((tab: V2Tab) => {
    if (tab === 'inicio') { handleHome(); return; }
    if (tab === 'jornada') setJourneyReload(n => n + 1);
    const status: AppState['status'] = tab === 'praticar' ? 'selection' : tab === 'jornada' ? 'journey' : tab === 'games' ? 'challenges' : 'profile';
    isStartingRef.current = false;
    setState(p => ({ ...p, status, content: null, journeyContext: null, christmasContext: null, fredLesson: null, resumeProgress: null }));
  }, [handleHome]);

  // Botão voltar do celular (e do navegador): cada tela sabe para onde
  // volta. No Início, voltar sai do app, como em qualquer aplicativo.
  // Antes o app não usava o histórico do navegador, e o voltar do
  // Android fechava o app no meio de um exercício.
  // Idade do aluno → público dos contextos dos exercícios (criança,
  // adolescente ou adulto). Ver services/contextos.ts.
  useEffect(() => {
    definirAlunoContexto(state.user?.userId || null, (state.user as any)?.age || null);
  }, [state.user?.userId, (state.user as any)?.age]);

  // Uma tela da v2 pode tratar o voltar por dentro (ex.: Praticar no
  // passo do assunto volta para as habilidades sem sair da aba).
  const backOverride = useRef<(() => boolean) | null>(null);
  const goBack = useCallback(() => {
    if (cardAberto) { setCardAberto(false); return; }
    if (backOverride.current?.()) return;
    const st = state.status;
    const to = (status: AppState['status']) => setState(p => ({ ...p, status }));
    switch (st) {
      case 'quiz': case 'gapfill': case 'writing':
        // Folha aberta: voltar = ficar no exercício.
        if (confirmarSaida) setConfirmarSaida(false); else pedirSaida();
        return;
      case 'results': case 'level_up':
        handleExitActivity(); return;
      case 'fred_lesson':
        if (state.fredOrigin) backToJourney(); else openFredCatalog(state.fredLesson?.level ?? null);
        return;
      // O Fred explica mora no Praticar: voltar do catálogo leva para lá.
      case 'fred_explains': to('selection'); return;
      case 'fred_vocab':
        if (state.fredOrigin) backToJourney(); else openFredCatalog(state.vocabLesson?.level ?? null, 'vocabulario');
        return;
      case 'placement_test': case 'placement_result': to('placement_hub'); return;
      case 'placement_hub': case 'plan_setup': case 'dashboard': to('selection'); return;
      case 'my_activities': case 'ranking_history': to('profile'); return;
      case 'minhas_aulas': if (origemAulas.current === 'profile') to('profile'); else handleHome(); return;
      case 'chat': if (isGuest) handleHome(); else to('profile'); return;
      case 'christmas_share': openChristmas('challenge'); return;
      default: handleHome();
    }
  }, [state.status, state.fredOrigin, state.fredLesson, state.vocabLesson, handleExitActivity, backToJourney, openFredCatalog, handleHome, confirmarSaida, pedirSaida, cardAberto]);
  // Voltar das telas internas: aluno volta para a aba de origem; visitante, para o início dele.
  const voltarInterno = isGuest ? handleHome : goBack;
  useBackButton(state.status, ['login', 'loading', 'access_gate', 'guide_selection', 'home', homeOf(state.user)], goBack);

  // ── Aviso do teto diário de XP ────────────────────────────────
  // O perfil chega em tempo real (subscribeToUser), então o aviso pega o
  // teto vindo de qualquer lugar: exercício, aula do Fred, Duelo ou Games.
  // Mostra uma vez por dia por aluno (marca no aparelho) e só em telas
  // tranquilas: nunca no meio de um exercício, de uma partida ou da
  // comemoração de patente.
  const exerciciosHoje = contarExerciciosDoDia(state.activityHistory, todayKey());
  const telaTranquila = ['results', 'home', 'selection', 'journey', 'profile', 'fred_explains', 'fred_lesson', 'fred_vocab'].includes(state.status);
  useEffect(() => {
    const u = state.user;
    if (!u || isGuest || avisoTeto || !telaTranquila || !isDailyXpCapReached(u.gamification)) return;
    const chave = `freedom_teto_${u.userId}_${todayKey()}`;
    try {
      if (localStorage.getItem(chave)) return;
      localStorage.setItem(chave, '1');
    } catch { return; }
    setAvisoTeto(true);
  }, [state.user?.gamification.dailyXpEarned, state.user?.gamification.lastXpGainDate, telaTranquila]); // eslint-disable-line react-hooks/exhaustive-deps

  // Com a barra de abas na tela, os botões flutuantes (Fred, reportar
  // erro, convite de jogo) sobem para não ficar por baixo dela.
  useEffect(() => {
    document.body.classList.toggle('v2-com-abas', !!activeTab);
    return () => document.body.classList.remove('v2-com-abas');
  }, [activeTab]);

  return (
    <div className="min-h-screen bg-[#1B1714] text-white selection:bg-[#f7931e] selection:text-[#222222]" style={{ fontFamily: "'Figtree', system-ui, sans-serif" }}>
      <ToastHost />
      {/* Convites de jogo chegam em tempo real em qualquer tela (menos dentro da própria aba Games, que já trata). */}
      {state.user && isApproved(state.user) && !isGuest && state.status !== 'challenges' && state.status !== 'access_gate' && (
        <GameInviteBanner uid={state.user.userId} onJoin={(code) => { setGameJoin(code); setState(p => ({ ...p, status: 'challenges' })); }} />
      )}
      {state.status !== 'admin_panel' && state.status !== 'christmas_share' && state.status !== 'home' && state.status !== 'login' && !['quiz', 'gapfill', 'writing', 'results', 'fred_explains', 'fred_lesson', 'fred_vocab', 'placement_test', 'placement_result', 'access_gate', 'guide_selection', 'loading'].includes(state.status) && !activeTab /* telas novas das abas têm o próprio topo; a tela 'Gerando' cobre tudo e o topo antigo aparecia por trás */ && !(isGuest && ['selection', 'profile', 'christmas'].includes(state.status)) /* visitante: telas da v2 com topo próprio */ && (
        <Header onLogout={handleLogout} onHome={handleHome} onOpenChat={isGuest ? undefined : () => setState(p => ({ ...p, status: 'chat', activeChatUserId: undefined }))} user={state.user} />
      )}
      {confirmarSaida && state.user && ['quiz', 'gapfill', 'writing'].includes(state.status) && (() => {
        const d = loadDraft(state.user.userId);
        return <SairExercicio detalhe={`${d ? resumoDoRascunho(d).pergunta : 'Seu progresso'}. O progresso fica salvo até amanhã.`} onFicar={() => setConfirmarSaida(false)} onSair={sairGuardando} />;
      })()}
      {/* Teto diário de XP: uma vez por dia, na primeira tela tranquila depois de bater 1.000 XP. */}
      {avisoTeto && <TetoAtingido onFechar={() => setAvisoTeto(false)} />}
      {/* Cota do dia: a folha da meta aparece por cima do resultado (depois da Nova patente e do aviso do teto, se houver). */}
      {showDailyLimitModal && state.user && state.status === 'results' && !showExtraModal && !avisoTeto && (
        <MetaConcluida feitos={getDailyAllowance(state.user.gamification)} custo={EXTRA_DAILY_COST}
          onFechar={() => setShowDailyLimitModal(false)}
          onQueroMais={() => { setShowDailyLimitModal(false); setShowExtraModal(true); }}
          onCriarCard={exerciciosHoje >= INSTA_META ? () => { setShowDailyLimitModal(false); setMetaAgora(false); setCardAberto(true); } : undefined} />
      )}
      {metaAgora && state.status === 'results' && !avisoTeto && !showDailyLimitModal && !showExtraModal && !cardAberto && (
        <MetaCumprida meta={INSTA_META} cheio={INSTA_CHEIO} arroba={INSTA_ARROBA}
          onFechar={() => setMetaAgora(false)}
          onCriarCard={() => { setMetaAgora(false); setCardAberto(true); }} />
      )}
      {cardAberto && state.user && !isGuest && (
        <CardDoDia user={state.user} exerciciosHoje={exerciciosHoje} onFechar={() => setCardAberto(false)} onEvento={(n) => tracker.event(n)} />
      )}
      {showExtraModal && state.user && (
        <PacoteExtra feitos={getDailyAllowance(state.user.gamification)} custo={EXTRA_DAILY_COST} saldo={state.user.gamification.frBalance || 0}
          comprando={buyingExtra} onComprar={handleBuyExtraDaily} onFechar={() => setShowExtraModal(false)} tetoAtingido={isDailyXpCapReached(state.user.gamification)} />
      )}
      {(state.status === 'home' || state.status === 'selection') && state.user && unreadMessages.length > 0 && (
        <AdminMessageModal
          key={unreadMessages[0].id}
          notification={unreadMessages[0]}
          remaining={unreadMessages.length - 1}
          onRead={async (id) => {
            const userId = state.user!.userId;
            // Some da tela na hora; a gravação segue em segundo plano.
            setState(p => p.user ? ({ ...p, user: { ...p.user, notifications: (p.user.notifications || []).map(n => n.id === id ? { ...n, read: true } : n) } }) : p);
            try { await api.markNotificationRead(userId, id); } catch { /* reaparece no próximo login; sem drama */ }
          }}
        />
      )}
      {state.status === 'level_up' && state.newTierReached && (
        <NovaPatente tier={state.newTierReached} xp={state.user?.gamification.xp || 0} onContinuar={() => setState(p => ({ ...p, status: 'results' }))} />
      )}
      {pendingChallenge && state.user && (
        // Convite para uma Liga em Grupo, mostrado ao entrar no app (v2).
        // Fechar sem responder só esconde: o convite continua na tela da Liga.
        <Folha titulo="Convite para uma liga" onClose={() => setPendingChallenge(null)}>
          <CartaoConvite liga={pendingChallenge} eu={state.user.userId} ocupado={respondendoLiga}
            onResponder={async (aceitar) => {
              if (respondendoLiga) return;
              setRespondendoLiga(true);
              try {
                await responderConviteLiga(pendingChallenge, state.user!.userId, aceitar);
                showToast(aceitar ? `Você entrou na liga "${pendingChallenge.name}". Cada exercício agora conta XP para ela.` : 'Convite recusado.', aceitar ? 'success' : 'info');
                setPendingChallenge(null);
              } catch (e) {
                showToast(e instanceof Error ? e.message : 'Não deu para responder o convite.', 'error');
              } finally { setRespondendoLiga(false); }
            }} />
        </Folha>
      )}
      {state.status === 'loading' && (
        // Tela "Gerando" da v2: o Fred prepara o exercício (geração por IA leva alguns segundos).
        <div className="v2 v2-gerando" role="status" aria-live="polite">
          <img src="/fred/fred-professor.webp" alt="" className="v2-gerando__fred" />
          {/* 'loading' serve para três momentos: abrir o app, gerar um exercício e salvar o resultado. */}
          <h3 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>
            {state.content ? 'Salvando seu resultado' : state.theme ? 'O Fred está preparando seu exercício' : 'Carregando'}
          </h3>
          <p className="v2-suave" style={{ margin: '8px 0 0', fontSize: 15, lineHeight: 1.5, maxWidth: 300 }}>
            {!state.content && state.theme ? `${state.theme === Theme.Reading ? 'Leitura' : state.theme}${state.level ? `, nível ${state.level}` : ''}. Leva alguns segundos.` : 'Só um instante.'}
          </p>
          <span className="v2-gerando__barra" aria-hidden="true"><span /></span>
        </div>
      )}
      {state.status === 'error' && (
        <div className="v2 v2-ex" role="alert" style={{ padding: '14px 20px 40px' }}>
          <div className="v2-nivel-res">
            <img src="/fred/fred-ops.webp" alt="" className="v2-nivel-res__fred" />
            <h1 className="v2-nivel-res__titulo">Algo deu errado</h1>
            <p className="v2-nivel-res__desc">{state.errorMessage}</p>
            <div className="v2-nivel-res__acoes">
              {state.errorAction === 'retry_finish' && pendingFinishRef.current && (
                <button type="button" onClick={() => { const p = pendingFinishRef.current; if (p) handleFinish(p.score, p.total); }} className="v2-botao v2-botao--principal v2-botao--largo">Tentar registrar de novo</button>
              )}
              {state.errorAction === 'reload'
                ? <button type="button" onClick={() => window.location.reload()} className="v2-botao v2-botao--principal v2-botao--largo">Tentar de novo</button>
                : <button type="button" onClick={handleHome} className={`v2-botao v2-botao--largo${state.errorAction === 'retry_finish' ? '' : ' v2-botao--principal'}`}>Voltar ao Início</button>}
            </div>
          </div>
        </div>
      )}
      {state.status === 'home' && state.user && (
        <HomeScreen
          user={state.user}
          isGuest={isGuest}
          duelBadge={duelBadge}
          onStartJourney={handleStartJourney}
          onOpenJourney={() => goTab('jornada')}
          onOpenPractice={() => goTab('praticar')}
          onOpenFredExplains={() => openFredCatalog(null)}
          onOpenGames={() => goTab('games')}
          retomada={(() => { const d = loadDraft(state.user.userId); return d && draftHasProgress(d) ? resumoDoRascunho(d) : null; })()}
          onRetomar={retomarRascunho}
          exerciciosHoje={exerciciosHoje}
          onOpenCard={() => setCardAberto(true)}
          onOpenAulas={isGuest ? undefined : () => abrirAulas('home')}
          onOpenAdmin={isAdminUser(state.user) ? () => setState(p => ({ ...p, status: 'admin_panel' })) : undefined}
        />
      )}
      {/* Telas novas das abas: ficam fora do <main> antigo (que tem container e margens da v1). */}
      {state.status === 'challenges' && state.user && <GamesScreen user={state.user} onHome={handleHome} onUserUpdate={handleUserUpdate} onBadgeChange={setDuelBadge} initialJoin={gameJoin} onJoinConsumed={() => setGameJoin(null)} />}
      {state.status === 'selection' && state.user && !isGuest && (
        <PracticeScreen
          user={state.user}
          isAdmin={isAdminUser(state.user)}
          onStart={handleStart}
          onOpenFredExplains={() => openFredCatalog(null)}
          onStartPlacement={() => setState(p => ({ ...p, status: 'placement_hub' }))}
          onOpenAdmin={() => setState(p => ({ ...p, status: 'admin_panel' }))}
          onBuyExtra={() => setShowExtraModal(true)}
          backOverride={backOverride}
          initialLevel={state.level}
        />
      )}
      {state.status === 'journey' && state.user && (
        <JourneyMap
          user={state.user}
          onStartExercise={handleStartJourney}
          reloadToken={journeyReload}
          onExplain={openFredForTopic}
          onExplainVocab={openVocabForStep}
          backOverride={backOverride}
        />
      )}
      {state.status === 'profile' && state.user && !isGuest && (
        <ProfileHub
          user={state.user}
          isAdmin={isAdminUser(state.user)}
          onUpdate={handleUserUpdate}
          onOpenActivities={() => setState(p => ({ ...p, status: 'my_activities' }))}
          onOpenAulas={isGuest ? undefined : () => abrirAulas('profile')}
          onOpenHallOfFame={() => setState(p => ({ ...p, status: 'ranking_history' }))}
          onStartPlacement={() => setState(p => ({ ...p, status: 'placement_hub' }))}
          onOpenAdmin={() => setState(p => ({ ...p, status: 'admin_panel' }))}
          onOpenMessages={() => setState(p => ({ ...p, status: 'chat', activeChatUserId: null }))}
          onLogout={handleLogout}
          backOverride={backOverride}
        />
      )}
      {/* Telas internas redesenhadas (29/12): também fora do <main> antigo. */}
      {state.status === 'access_gate' && state.user && (
          <AccessGateScreen
            user={state.user}
            onLogout={handleLogout}
            onApproved={async (fresh) => {
              const user = withAccessType(fresh);
              showToast('Seu acesso foi liberado. Boas-vindas ao FreedomApp!', 'success', 6000);
              const [plan, history] = await Promise.all([api.getPlan(user.userId), api.getHistory(user.userId)]);
              setState(p => ({ ...p, user, studyPlan: plan, activityHistory: history, ...landingState(user) }));
            }}
          />
        )}
      {state.status === 'placement_hub' && state.user && (
          <PlacementHubScreen
            user={state.user}
            onHome={voltarInterno}
            onStartSkill={(skill) => setState(p => ({ ...p, status: 'placement_test', activePlacementSkill: skill }))}
            onUserUpdate={handleUserUpdate}
          />
        )}
      {state.status === 'minhas_aulas' && state.user && !isGuest && (
        <MinhasAulasScreen user={state.user} onVoltar={goBack} onPraticar={(level, theme, topic) => { handleStart(level, theme, topic); }} />
      )}
      {state.status === 'my_activities' && state.user && <MyActivitiesScreen user={state.user} history={state.activityHistory} onHome={voltarInterno} onRedoActivity={handleStart} />}
      {state.status === 'ranking_history' && <RankingHistoryScreen onHome={voltarInterno} />}
      {state.status === 'chat' && state.user && <ChatScreen user={state.user} onHome={voltarInterno} activeChatUserId={state.activeChatUserId} />}
      {state.status === 'profile' && state.user && isGuest && <ProfileScreen user={state.user} onHome={handleHome} onUpdate={handleUserUpdate} />}
      {activeTab && <TabBar active={activeTab} onSelect={goTab} gamesBadge={duelBadge} />}
      {activeTab && state.user && <SideNav active={activeTab} onSelect={goTab} gamesBadge={duelBadge} user={state.user} />}
      {state.status === 'guide_selection' && <GuideSelectionScreen onHome={handleHome} userName={state.user?.userName || ""} onSelect={async (g) => { if (state.user) { await api.updateGuide(state.user.userId, g); const updated = { ...state.user, guide: g }; setState(p => ({ ...p, user: updated, ...landingState(updated) })); } }} />}
      {/* Conta "Não sou aluno": início próprio da v2 (convite para a aula grátis + prévia do app). */}
      {state.status === 'selection' && state.user && isGuest && (
        <VisitanteScreen
          user={state.user}
          onOpenProfile={() => setState(p => ({ ...p, status: 'profile' }))}
          onOpenChristmas={CHRISTMAS_ACTIVE ? () => openChristmas('challenge') : undefined}
          onLogout={handleLogout}
          onAgendar={() => tracker.event('visitante_aula_gratis')}
        />
      )}
      <main className="container mx-auto px-4">
        {state.status === 'login' && <LoginScreen onLogin={async (rawUser) => {
          const user = withAccessType(rawUser);
          // Conta nova/pendente/bloqueada: vai direto para a porta de entrada.
          if (!isApproved(user)) { setState(p => ({ ...p, user, status: 'access_gate' })); return; }
          setState(p => ({ ...p, status: 'loading' }));
          const [plan, history] = await Promise.all([api.getPlan(user.userId), api.getHistory(user.userId)]);
          setState(p => ({ ...p, user, studyPlan: plan, activityHistory: history, ...landingState(user) }));
        }} />}
        {CHRISTMAS_ACTIVE && state.status === 'selection' && state.user && isAdminUser(state.user) && (
          <ChristmasStoriesBanner />
        )}
        {state.status === 'admin_panel' && (state.user?.username.toLowerCase() === 'admin' || state.user?.isAdmin) && <AdminPanel onBack={handleHome} />}
        {state.status === 'placement_test' && state.user && state.activePlacementSkill && (
          <PlacementSkillTestScreen
            user={state.user}
            skill={state.activePlacementSkill}
            onHome={goBack}
            onComplete={async (result) => {
              // Grava o resultado da habilidade e navega para a tela de resultado.
              try {
                if (state.user && state.activePlacementSkill) {
                  const skill = state.activePlacementSkill;
                  const updatedUser = await api.saveSkillPlacementResult(state.user.userId, skill, {
                    skill,
                    level: result.level,
                    score: result.score,
                    completedAt: Date.now(),
                    resumeFromLevel: result.resumeFromLevel,
                  });
                  setState(p => ({
                    ...p,
                    user: updatedUser,
                    status: 'placement_result',
                    placementResultLevel: result.level,
                    placementResultScore: result.score,
                  }));
                }
              } catch (e) {
                console.error('Erro ao salvar resultado do nivelamento:', e);
                // Mesmo se a gravação falhar, mostra o resultado ao aluno.
                setState(p => ({
                  ...p,
                  status: 'placement_result',
                  placementResultLevel: result.level,
                  placementResultScore: result.score,
                }));
              }
            }}
          />
        )}
        {state.status === 'placement_test' && !state.activePlacementSkill && (
          <PlacementTestScreen onFinish={handlePlacementFinish} onHome={handleHome} />
        )}
        {state.status === 'placement_result' && state.activePlacementSkill && state.placementResultLevel && (
          <PlacementResultScreen
            skill={state.activePlacementSkill}
            level={state.placementResultLevel}
            score={state.placementResultScore ?? 0}
            onBackToHub={() => setState(p => ({ ...p, status: 'placement_hub', activePlacementSkill: null, placementResultLevel: null, placementResultScore: null }))}
          />
        )}
        {state.status === 'plan_setup' && state.user && <StudyPlanSetup user={state.user} onCancel={handleHome} onPlanGenerated={async (newPlan) => { if (state.user) await api.savePlan(state.user.userId, newPlan); setState(prevState => ({ ...prevState, studyPlan: newPlan, status: 'dashboard' })); }} />}
        {state.status === 'dashboard' && state.studyPlan && state.user && <DashboardScreen plan={state.studyPlan} user={state.user} history={state.activityHistory} onUpdatePlan={async (updatedPlan) => { if (state.user) await api.savePlan(state.user.userId, updatedPlan); setState(prevState => ({ ...prevState, studyPlan: updatedPlan })); }} onHome={handleHome} onResetPlan={async () => { await api.deletePlan(state.user!.userId); setState(p => ({ ...p, studyPlan: null, status: 'plan_setup' })); }} onStartTask={(t) => handleStart(state.studyPlan!.inputs.level, t.relatedTheme!, t.description)} />}
        {state.status === 'christmas' && state.user && (
          <ChristmasScreen
            key={christmasTab}
            user={state.user}
            onHome={handleHome}
            onStartExercise={handleStartChristmas}
            onOpenShare={(day) => setState(p => ({ ...p, status: 'christmas_share', christmasShareDay: day }))}
            reloadToken={christmasReload}
            initialTab={christmasTab}
          />
        )}
        {state.status === 'christmas_share' && state.user && state.christmasShareDay && (
          <ChristmasShareScreen
            user={state.user}
            day={state.christmasShareDay}
            onBack={() => openChristmas('challenge')}
            onOpenStories={() => openChristmas('stories')}
          />
        )}
        {state.status === 'fred_explains' && state.user && (
          <FredExplainsScreen
            user={state.user}
            onHome={() => setState(p => ({ ...p, status: 'selection' }))}
            onOpenLesson={openFredLesson}
            initialLevel={state.fredInitialLevel}
            onOpenVocab={(e) => openVocabLesson(e, null)}
            initialTab={state.fredTab || 'gramatica'}
          />
        )}
        {state.status === 'fred_vocab' && state.user && state.vocabLesson && (
          <VocabLessonScreen
            key={state.vocabLesson.id}
            user={state.user}
            entry={state.vocabLesson}
            onBack={state.fredOrigin ? backToJourney : () => openFredCatalog(state.vocabLesson?.level ?? null, 'vocabulario')}
            backOverride={backOverride}
            onStartJourneyExercise={state.fredOrigin ? async () => {
              const o = state.fredOrigin;
              if (!o) return false;
              const node = buildSeasonNodes(o.journeyId, o.season)[o.nodeIndex];
              if (!node) return false;
              return handleStartJourney(o.journeyId, o.season, node, o.nextKind);
            } : undefined}
          />
        )}
        {state.status === 'fred_lesson' && state.user && state.fredLesson && (
          <FredLessonScreen
            user={state.user}
            entry={state.fredLesson}
            onBack={state.fredOrigin ? backToJourney : () => openFredCatalog(state.fredLesson?.level ?? null)}
            onOpenLesson={(e) => openFredLesson(e, null)}
            onUserUpdate={handleUserUpdate}
            onPractice={(level, theme, topic) => { handleStart(level, theme, topic); }}
            journeyOrigin={state.fredOrigin ?? null}
            backOverride={backOverride}
            // Reconstrói o nó do Step a partir da origem e reaproveita o
            // handleStartJourney inteiro (trava de clique, cota, banco).
            onStartJourneyExercise={async () => {
              const o = state.fredOrigin;
              if (!o) return false;
              // O aluno foi para o exercício: o rascunho da aula fica
              // guardado, mas o app não deve reabrir a aula no login.
              if (state.user) leaveFredDraft(state.user.userId);
              const node = buildSeasonNodes(o.journeyId, o.season)[o.nodeIndex];
              if (!node) return false;
              return handleStartJourney(o.journeyId, o.season, node, o.nextKind);
            }}
          />
        )}
        {/* Enquanto a Frida está desativada, passamos 'Fred' fixo em vez de
            state.user.guide: assim até quem escolheu Frida no passado vê o
            Fred. Quando a Frida for lançada, basta voltar para state.user.guide. */}
        {state.status === 'quiz' && state.content && <QuizScreen content={state.content} onFinish={handleFinish} onHome={pedirSaida} level={state.level!} theme={state.theme!} topic={state.subTopic!} guide={'Fred'} userName={state.user?.fullName || state.user?.userName} journeyLabel={journeyLabel} initialIndex={state.resumeProgress?.index} initialScore={state.resumeProgress?.score} onProgress={(index, score) => state.user && updateDraftProgress(state.user.userId, { index, score })} />}
        {state.status === 'gapfill' && state.content && state.user && <GapFillScreen content={state.content} level={state.level!} theme={state.theme!} topic={state.subTopic!} onFinish={handleFinish} onHome={pedirSaida} guide={'Fred'} userName={state.user.fullName || state.user.userName} initialIndex={state.resumeProgress?.index} initialScore={state.resumeProgress?.score} onProgress={(index, score) => updateDraftProgress(state.user!.userId, { index, score })} />}
        {state.status === 'writing' && state.content && <WritingScreen content={state.content} level={state.level!} theme={state.theme!} topic={state.subTopic!} onFinish={(s) => handleFinish(s, 100)} onHome={pedirSaida} initialText={state.resumeProgress?.text} onTextChange={(text) => state.user && updateDraftProgress(state.user.userId, { text })} />}
        {state.status === 'results' && (
          <ResultsScreen
            userName={state.user?.fullName || state.user?.userName}
            score={state.score}
            totalQuestions={state.theme === Theme.Writing && !state.content?.gapItems?.length ? 100 : (state.content?.gapItems?.length || state.content?.questions.length || 10)}
            onRetry={() => {
              const screen: DraftScreen = state.content?.gapItems?.length ? 'gapfill' : (state.theme === Theme.Writing ? 'writing' : 'quiz');
              if (state.user && state.content && state.level && state.theme && state.subTopic) {
                saveDraft(state.user.userId, { screen, level: state.level, theme: state.theme, subTopic: state.subTopic, content: state.content, journeyContext: state.journeyContext ?? null, christmasContext: state.christmasContext ?? null });
              }
              tracker.event('ex_start'); tracker.event('ex_retry');
              setState(p => ({ ...p, status: screen, resumeProgress: null }));
            }}
            onHome={() => handleExitActivity()}
            onPracticeMore={() => {
              isStartingRef.current = false;
              if (state.user) clearDraft(state.user.userId);
              setState(prev => ({ ...prev, status: 'selection', content: null, newTierReached: null, resumeProgress: null }));
            }}
            xpGained={state.lastXpGained}
            frGained={state.lastFrGained}
            wasRepeat={state.lastWasRepeat}
            tetoDoDia={state.lastDailyCapped}
            metaAgora={metaAgora}
            journeyLabel={journeyLabel}
            journeyNext={state.journeyContext ? journeyNext : null}
            onJourneyNext={handleJourneyNext}
            // Só oferece a revisão quando o tópico do exercício existe no
            // catálogo do Fred (gramática da trilha ou da prática livre
            // com o mesmo nome de tema).
            reviewTopic={state.christmasContext ? undefined : reviewEntry?.topic}
            christmas={state.christmasContext ? {
              dayCompleted: !!state.christmasLast?.dayCompleted,
              dayDone: state.christmasLast?.dayDone ?? null,
              preview: !!state.christmasContext.preview,
              onShare: () => { const d = state.christmasContext!.day; if (state.user) clearDraft(state.user.userId); setState(p => ({ ...p, status: 'christmas_share', christmasShareDay: d, christmasContext: null, content: null })); },
            } : undefined}
            onReviewWithFred={reviewEntry && !state.christmasContext ? () => { isStartingRef.current = false; openFredLesson(reviewEntry); } : undefined}
          />
        )}
      </main>
      {!['christmas_share', 'chat', 'fred_vocab', 'fred_lesson'].includes(state.status) && <a href="https://wa.me/message/JZDOD5MBRXEAO1" target="_blank" rel="noopener noreferrer" className="fixed bottom-6 left-6 z-50 v2-reportar group" title="Avisar um erro para a escola" aria-label="Avisar um erro para a escola"><AlertTriangle className="w-[18px] h-[18px]" /><span className="v2-reportar__texto">Avisar erro</span></a>}
      {/* Sem o Fred flutuante nas Mensagens (cobria o botão de enviar), na prova do nivelamento (ele poderia dar a resposta)
          e nas aulas do Fred explica (cobria o botão do rodapé; a aula já é a explicação). O "Avisar erro" também sai das aulas.
          Nos Games o Fred também sai: no meio de um duelo ou de um Quiz Party ele poderia dar a resposta da pergunta. */}
      {state.user && state.user.guide && !isGuest && !['login', 'loading', 'access_gate', 'christmas_share', 'chat', 'placement_test', 'fred_vocab', 'fred_lesson', 'challenges'].includes(state.status) && (
        <div className="fixed bottom-0 right-0 z-[200] pointer-events-none">
          <div className="pointer-events-auto">
             {/* guide fixo em 'Fred' enquanto a Frida não é lançada (ver comentário acima) */}
             <GuideChat guide={'Fred'} userName={state.user.userName} user={state.user} onUserUpdate={handleUserUpdate} onGenerateActivity={handleStart} />
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
