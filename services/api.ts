import { Level, Theme, GeneratedContent, ActivityRecord, StudyPlan, UserSession, AccessStatus, AccessType, GuideCharacter, UserGamification, UserChallenge, DirectMessage, AdminNotification, RankingSnapshot, RankingEntry, WeeklyBadge, PlacementSkill, PlacementBankEntry, SkillPlacementResult, PlacementResults, PLACEMENT_VARIATIONS_PER_SKILL } from '../types';
import { JourneyContext, JourneyId, JourneyKind, JourneyProgressDoc } from '../journeys';
import { FredLesson, FredProgressDoc, LessonProgress, LessonDocStatus } from '../fredExplains';
import { DAILY_LIMIT, EXTRA_DAILY_COST, todayKey } from '../dailyLimit';
import { deepFixEscapedText } from '../textFix';
import { deepShuffleQuestions } from '../shuffleOptions';
import type { XmasCompletion } from './christmasApi';
import { convivioApi } from './convivioApi';
import { auth, db, storage } from './firebase';
import { signInWithEmailAndPassword, signInWithCustomToken, sendPasswordResetEmail, onAuthStateChanged, signOut } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, setDoc, updateDoc, query, where, deleteDoc, addDoc, onSnapshot } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';

// Endpoint da function que concede XP/moedas no servidor (à prova de fraude).
const AWARD_URL = import.meta.env.DEV
  ? 'http://localhost:8888/.netlify/functions/award-activity'
  : '/.netlify/functions/award-activity';

// Endpoint que entrega os exercícios da Journey to Fluency (busca no
// banco compartilhado e, só se não existir, gera com a IA).
const JOURNEY_URL = import.meta.env.DEV
  ? 'http://localhost:8888/.netlify/functions/journey-content'
  : '/.netlify/functions/journey-content';

// Endpoint do "Fred explica" (aulas de gramática). Nunca chama a IA
// diretamente: devolve a aula do banco ou manda gerar em background.
const FRED_URL = import.meta.env.DEV
  ? 'http://localhost:8888/.netlify/functions/fred-explains'
  : '/.netlify/functions/fred-explains';

// Endpoint das decisões do administrador (aprovar, bloquear, senha,
// saldo). Tudo conferido no servidor — ver netlify/functions/admin-access.js.
const ADMIN_URL = import.meta.env.DEV
  ? 'http://localhost:8888/.netlify/functions/admin-access'
  : '/.netlify/functions/admin-access';

// Recomeço das Freedom Coins no lançamento da v2 (só admin).
// Ver netlify/functions/fr-recomeco.js.
const FR_RECOMECO_URL = import.meta.env.DEV
  ? 'http://localhost:8888/.netlify/functions/fr-recomeco'
  : '/.netlify/functions/fr-recomeco';

export interface FrRecomecoEstado {
  status: 'rodando' | 'feito' | 'desfeito';
  iniciadoEm?: number; feitoEm?: number; desfeitoEm?: number;
  alunos?: number; totalFr?: number; duelos?: number;
  devolvidos?: number; totalDevolvido?: number; duelosDevolvidos?: number;
}
export interface FrRecomecoSimulacao {
  alunosComSaldo: number; totalFr: number; maiorSaldo: number;
  duelosComAposta: number; frEmApostas: number; totalContas: number;
  estado: FrRecomecoEstado | null;
}

// Endpoint da conta do aluno: login por @usuário, cadastro, ofensiva,
// cota diária, compras com FR$, perfil, seguir colegas e desafios
// entre colegas. Desde dez/2026 o navegador não grava mais nada disso
// direto no banco (o aluno conseguia mudar o próprio XP e saldo e até
// o cadastro dos colegas pelo DevTools); ver netlify/functions/account.js.
const ACCOUNT_URL = import.meta.env.DEV
  ? 'http://localhost:8888/.netlify/functions/account'
  : '/.netlify/functions/account';

// Erro com o status HTTP, para a tela saber diferenciar "senha errada"
// de "muitas tentativas" ou "conta suspensa".
class AccountError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

const accountCall = async (action: string, payload: Record<string, unknown> = {}, withAuth = true): Promise<any> => {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (withAuth) {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new AccountError('Sua sessão expirou. Faça login novamente.', 401);
    headers.Authorization = `Bearer ${token}`;
  }
  let res: Response;
  try {
    res = await fetch(ACCOUNT_URL, { method: 'POST', headers, body: JSON.stringify({ action, ...payload }) });
  } catch {
    throw new AccountError('Sem conexão com o servidor. Confira sua internet e tente de novo.', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new AccountError(data.error || `Erro ${res.status}`, res.status);
  return data;
};

// Dados pessoais (e-mail, idade, gênero, avisos e motivo de bloqueio)
// ficam em users_private/{uid}, que só o dono e o admin leem. O resto
// do app continua vendo um UserSession só, com tudo junto.
const PRIVATE_FIELDS = ['email', 'age', 'gender', 'notifications', 'blockReason', 'bloqueados'] as const;
const mergePrivate = (pub: any, priv: any | null): UserSession => {
  const u = { ...pub };
  if (priv) for (const f of PRIVATE_FIELDS) if (priv[f] !== undefined) u[f] = priv[f];
  return u as UserSession;
};
const readPrivate = async (uid: string): Promise<any | null> => {
  try {
    const snap = await getDoc(doc(db, 'users_private', uid));
    return snap.exists() ? snap.data() : null;
  } catch { return null; }
};

// Registro de uma decisão de acesso (coleção access_log).
export interface AccessLogEntry {
  userId: string; fullName: string; username: string; email: string;
  decision: 'approve' | 'reject' | 'block' | 'unblock'; status: AccessStatus;
  reason?: string; by: string; byName?: string; at: number;
}

// ── Helpers de período ────────────────────────────────────────

// Retorna a chave da semana ISO: "2026-W18"
const getWeekKey = (date: Date = new Date()): string => {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
};

// Retorna a chave do mês: "2026-04"
const getMonthKey = (date: Date = new Date()): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

// Retorna a chave do ano: "2026"
const getYearKey = (date: Date = new Date()): string =>
  `${date.getFullYear()}`;

// ── XP de um aluno no período do ranking ─────────────────────
// Usado pelo ranking da v1 (Praticar) e pelo pódio do Início da v2.
// Semana e mês só contam se o aluno pontuou no período atual (os
// contadores zeram na primeira atividade do período seguinte).
// Ano: em 2026 usa o XP total, porque o yearlyXp só passou a existir
// no meio do ano e o app foi lançado em 2026. A partir de 2027 usa o
// yearlyXp do ano corrente; antes, o filtro "ano" mostraria o XP de
// todos os tempos com o nome de ranking do ano.
// 'AllTime' = "Sempre": o XP acumulado desde o primeiro exercício (pedido de 29/12).
export type LeaderboardFilter = 'Weekly' | 'Monthly' | 'Annual' | 'AllTime';
export const periodXpOf = (u: UserSession, filter: LeaderboardFilter, now: Date = new Date()): { xp: number; activities: number } => {
  const g = u.gamification || ({} as UserSession['gamification']);
  if (filter === 'Weekly') {
    return g.lastWeekKey === getWeekKey(now) ? { xp: g.weeklyXp || 0, activities: g.weeklyActivities || 0 } : { xp: 0, activities: 0 };
  }
  if (filter === 'Monthly') {
    return g.lastMonthKey === getMonthKey(now) ? { xp: g.monthlyXp || 0, activities: g.monthlyActivities || 0 } : { xp: 0, activities: 0 };
  }
  if (filter === 'AllTime') return { xp: g.xp || 0, activities: g.totalActivities || 0 };
  const year = getYearKey(now);
  if (year === '2026') return { xp: g.xp || 0, activities: g.totalActivities || 0 };
  return g.lastYearKey === year ? { xp: g.yearlyXp || 0, activities: 0 } : { xp: 0, activities: 0 };
};

// Label legível da semana: "Semana 18 • 2026"
const getWeekLabel = (weekKey: string): string => {
  const [year, week] = weekKey.split('-W');
  return `Semana ${week} • ${year}`;
};

// Label legível do mês: "Abril 2026"
const getMonthLabel = (monthKey: string): string => {
  const [year, month] = monthKey.split('-');
  const months = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  return `${months[parseInt(month) - 1]} ${year}`;
};

// Mensagens de parabéns por posição
const getCongratulationsMessage = (position: 1 | 2 | 3, weekLabel: string, xp: number): string => {
  const xpFormatted = xp.toLocaleString('pt-BR');
  if (position === 1) {
    return `🏆 Você foi o CAMPEÃO da ${weekLabel}! Incrível — você acumulou ${xpFormatted} XP e liderou todos os alunos da Freedom. Sua dedicação é inspiradora. Continue assim e conquiste mais uma semana no topo! 🚀`;
  }
  if (position === 2) {
    return `🥈 Parabéns! Você ficou em 2º lugar na ${weekLabel}, acumulando ${xpFormatted} XP. Você foi incrível essa semana! Está muito perto do topo — mais uma semana de foco e a coroa é sua! 💪`;
  }
  return `🥉 Que semana fantástica! Você ficou em 3º lugar na ${weekLabel} com ${xpFormatted} XP. Seu esforço está valendo a pena — continue praticando e logo você estará no topo do ranking! ⭐`;
};

// ══════════════════════════════════════════════════════════════
// NIVELAMENTO POR HABILIDADE — helpers e constantes
// ══════════════════════════════════════════════════════════════

// Custo em Freedom Reais (FR$) para refazer UMA habilidade dentro
// do período de cooldown. A primeira vez de cada habilidade é grátis.
const PLACEMENT_RETAKE_COST = 10;

// Dias que uma habilidade fica "bloqueada" para reteste gratuito
// após ser feita. Cada habilidade tem seu próprio ciclo.
const PLACEMENT_SKILL_COOLDOWN_DAYS = 30;

// Retorna a chave do trimestre de calendário fixo: "2026-Q3".
// Jan-Mar = Q1, Abr-Jun = Q2, Jul-Set = Q3, Out-Dez = Q4.
// É a chave que agrupa as variações do banco de perguntas: todas
// as questões geradas no mesmo trimestre compartilham esta chave,
// e o conteúdo se renova naturalmente quando o trimestre vira.
const getQuarterKey = (date: Date = new Date()): string => {
  const quarter = Math.floor(date.getMonth() / 3) + 1; // 0-2→1, 3-5→2, etc.
  return `${date.getFullYear()}-Q${quarter}`;
};

// Trimestre anterior — usado como rede de segurança quando o trimestre
// vira e o banco novo ainda está vazio. Sem isso, no dia 1º de cada
// trimestre TODO aluno cairia na geração ao vivo (lenta e sujeita a
// timeout), que é exatamente o que quebrava o nivelamento.
const getPreviousQuarterKey = (date: Date = new Date()): string => {
  const quarter = Math.floor(date.getMonth() / 3) + 1;
  return quarter === 1 ? `${date.getFullYear() - 1}-Q4` : `${date.getFullYear()}-Q${quarter - 1}`;
};

// Monta o ID de um documento do banco de perguntas de forma
// determinística: sempre a mesma habilidade + trimestre + variação
// gera o mesmo ID. Isso evita duplicatas e facilita a leitura direta.
const buildBankId = (skill: PlacementSkill, quarterKey: string, variation: number): string =>
  `${skill}_${quarterKey}_v${variation}`;

const INITIAL_GAMIFICATION: UserGamification = {
  xp: 0, frBalance: 0, streak: 0, lastLoginDate: null, dailyXpEarned: 0,
  lastXpGainDate: null, dailyActivitiesCount: 0, lastActivityDate: null,
  isPro: false, dailyChatCount: 0, lastChatDate: null, followers: [],
  following: [], followRequests: [], totalActivities: 0,
  // Novos campos de período
  weeklyXp: 0, monthlyXp: 0, yearlyXp: 0,
  weeklyActivities: 0, monthlyActivities: 0,
  lastWeekKey: null, lastMonthKey: null, lastYearKey: null,
  weeklyBadge: null,
  // Novo: nivelamento por habilidade (mapa vazio = nada nivelado ainda)
  placementResults: {},
  // Novo: pacote extra de exercícios (nenhum comprado)
  extraDailyAllowance: 0, extraDailyDate: null,
};

const clean = (obj: any) => JSON.parse(JSON.stringify(obj));

// ── Função para garantir campos novos em usuários antigos ─────
const ensureNewFields = (gamification: UserGamification): UserGamification => ({
  ...INITIAL_GAMIFICATION,
  ...gamification,
  weeklyXp: gamification.weeklyXp ?? 0,
  monthlyXp: gamification.monthlyXp ?? 0,
  yearlyXp: gamification.yearlyXp ?? 0,
  weeklyActivities: gamification.weeklyActivities ?? 0,
  monthlyActivities: gamification.monthlyActivities ?? 0,
  lastWeekKey: gamification.lastWeekKey ?? null,
  lastMonthKey: gamification.lastMonthKey ?? null,
  lastYearKey: gamification.lastYearKey ?? null,
  weeklyBadge: gamification.weeklyBadge ?? null,
  // Nivelamento por habilidade: preserva o existente ou inicia vazio
  placementResults: gamification.placementResults ?? {},
  // Pacote extra de exercícios: perfis antigos nascem sem compra
  extraDailyAllowance: gamification.extraDailyAllowance ?? 0,
  extraDailyDate: gamification.extraDailyDate ?? null,
});

export const api = {
  subscribeToAuthChanges: (callback: (user: any) => void) => {
    return onAuthStateChanged(auth, callback);
  },

  // Lê o perfil (público + privado) sem efeitos colaterais.
  _readUser: async (uid: string): Promise<UserSession | null> => {
    const [snap, priv] = await Promise.all([getDoc(doc(db, 'users', uid)), readPrivate(uid)]);
    if (!snap.exists()) return null;
    const data = mergePrivate(snap.data(), priv);
    data.gamification = ensureNewFields(data.gamification);
    return data;
  },

  getUserProfile: async (uid: string): Promise<UserSession | null> => {
    const data = await api._readUser(uid);
    if (!data) return null;
    // ── Ofensiva de login, calculada no servidor ───────────────
    // Numa tentativa à parte: se falhar, o aluno entra do mesmo jeito.
    if (data.gamification.lastLoginDate !== todayKey()) {
      try {
        const r = await accountCall('checkin');
        data.gamification.streak = r.streak;
        data.gamification.lastLoginDate = r.lastLoginDate;
      } catch (e) { console.warn('Não consegui registrar a ofensiva de hoje:', e); }
    }
    return data;
  },

  logout: async () => { await signOut(auth); },

  uploadProfilePhoto: async (userId: string, file: File): Promise<string> => {
    const fileRef = ref(storage, `profile_photos/${userId}_${Date.now()}`);
    await uploadBytes(fileRef, file);
    return await getDownloadURL(fileRef);
  },

  login: async (identifier: string, password?: string): Promise<UserSession | null> => {
    // (O atalho antigo de testes "admin" + senha fixa foi REMOVIDO:
    // ele abria o painel com a lista de alunos para qualquer pessoa
    // que conhecesse a senha de 2 caracteres. O admin agora é sempre
    // uma conta real do Firebase com isAdmin no documento.)
    try {
      let uid: string;
      if (!identifier.includes('@') || identifier.startsWith('@')) {
        // Login por @usuário: quem confere é o servidor (account.js), com
        // limite de tentativas. Antes o navegador procurava o e-mail do
        // aluno na lista de usuários, que por isso ficava aberta a
        // qualquer pessoa da internet.
        const { token } = await accountCall('login', { username: identifier, password: password || '' }, false);
        uid = (await signInWithCustomToken(auth, token)).user.uid;
      } else {
        uid = (await signInWithEmailAndPassword(auth, identifier.trim(), password!)).user.uid;
      }
      return await api.getUserProfile(uid);
    } catch (e: any) {
      // Conta desativada pelo admin (bloqueio): o Firebase recusa o
      // login com este código. Mensagem própria, em vez de "senha
      // incorreta", para o aluno saber com quem falar.
      if (e?.code === 'auth/user-disabled') {
        throw new Error('Seu acesso à plataforma está suspenso. Fale com a secretaria da Freedom.');
      }
      if (e?.code === 'auth/too-many-requests') {
        throw new Error('Muitas tentativas nesta conta. Espere alguns minutos ou use Esqueci minha senha.');
      }
      // Muitas tentativas, conta suspensa ou servidor fora: a mensagem
      // do servidor explica. Senha ou usuário errados: null (a tela diz).
      if (e instanceof AccountError && e.status !== 401 && e.status !== 400) throw new Error(e.message);
      return null;
    }
  },

  // @usuário livre? Conferido no servidor: a lista de alunos não fica
  // mais aberta para quem não entrou no app.
  checkUsername: async (username: string): Promise<{ available: boolean; invalid?: boolean }> => {
    try { return await accountCall('checkUsername', { username }, false); }
    catch { return { available: true }; } // na dúvida, o cadastro confere de novo
  },

  isUsernameTaken: async (username: string): Promise<boolean> => {
    const r = await api.checkUsername(username);
    return !r.available;
  },

  register: async (userData: { username: string, fullName: string, age: string, gender: string, email: string, password?: string, profilePhoto?: string | File }): Promise<UserSession> => {
    // A conta é criada no servidor: ele confere @usuário, e-mail e senha
    // e grava o perfil já com XP e saldo zerados. Antes o navegador
    // gravava o próprio perfil inicial, e dava para nascer com XP.
    const { token } = await accountCall('register', {
      username: userData.username, fullName: userData.fullName, age: userData.age,
      gender: userData.gender, email: userData.email, password: userData.password || '',
    }, false);
    const uid = (await signInWithCustomToken(auth, token)).user.uid;
    if (userData.profilePhoto instanceof File) {
      try {
        const url = await api.uploadProfilePhoto(uid, userData.profilePhoto);
        await accountCall('updateProfile', { profilePhoto: url });
      } catch (e) { console.warn('A conta foi criada, mas a foto não subiu:', e); }
    }
    const user = await api._readUser(uid);
    if (!user) throw new Error('A conta foi criada, mas não consegui abrir o perfil. Entre com seu usuário e senha.');
    return user;
  },

  requestPasswordReset: async (email: string): Promise<{ success: boolean; resetToken?: string }> => {
    try { await sendPasswordResetEmail(auth, email); return { success: true }; } catch (e) { return { success: false }; }
  },

  resetPassword: async (email: string, newPassword: string): Promise<boolean> => { return true; },

  admin_getAllUsers: async (): Promise<UserSession[]> => {
    const snap = await getDocs(collection(db, 'users'));
    // Só o admin consegue ler os dados privados; para os outros, a
    // leitura é recusada e o app segue sem eles (ranking, perfis).
    let privs = new Map<string, any>();
    try {
      const p = await getDocs(collection(db, 'users_private'));
      privs = new Map(p.docs.map(d => [d.id, d.data()]));
    } catch { /* não é admin */ }
    return snap.docs.map(d => {
      const data = mergePrivate(d.data(), privs.get(d.id) || null);
      data.gamification = ensureNewFields(data.gamification);
      return data;
    });
  },

  admin_getAllPlans: async (): Promise<Record<string, StudyPlan>> => {
    const snap = await getDocs(collection(db, 'plans'));
    const plans: Record<string, StudyPlan> = {};
    snap.forEach(d => plans[d.id] = d.data() as StudyPlan);
    return plans;
  },

  admin_getUserHistory: async (userId: string): Promise<ActivityRecord[]> => {
    const q = query(collection(db, 'history'), where('userId', '==', userId));
    const snap = await getDocs(q);
    // Duelos não são exercícios: ficam fora da ficha do aluno no painel.
    return snap.docs.map(d => d.data() as ActivityRecord).filter(h => (h.type as string) !== 'duel' && (h.type as string) !== 'game').sort((a, b) => b.date - a.date);
  },

  // ══════════════════════════════════════════════════════════════
  // LIBERAÇÃO DE ACESSO
  // ══════════════════════════════════════════════════════════════

  // Aluno novo clica em "Solicitar acesso": new/rejected → pending.
  // É a ÚNICA mudança de accessStatus que as regras do Firestore
  // deixam o próprio aluno fazer; todo o resto é do admin.
  requestAccess: async (userId: string): Promise<void> => {
    await updateDoc(doc(db, 'users', userId), { accessStatus: 'pending', accessRequestedAt: Date.now() });
  },

  // Escuta o PRÓPRIO documento em tempo real. Serve para a tela de
  // espera liberar sozinha quando o admin aprova, e para tirar do
  // app na hora um aluno que acabou de ser bloqueado.
  subscribeToUser: (userId: string, onChange: (user: UserSession | null) => void): (() => void) => {
    // Escuta os dois documentos (público e privado) e entrega juntos.
    let pub: any | null | undefined;
    let priv: any | null = null;
    const emit = () => {
      if (pub === undefined) return;
      if (pub === null) { onChange(null); return; }
      const data = mergePrivate(pub, priv);
      data.gamification = ensureNewFields(data.gamification);
      onChange(data);
    };
    const offPub = onSnapshot(doc(db, 'users', userId), (snap) => {
      pub = snap.exists() ? snap.data() : null; emit();
    }, (err) => console.warn('Erro ao acompanhar o perfil:', err));
    const offPriv = onSnapshot(doc(db, 'users_private', userId), (snap) => {
      priv = snap.exists() ? snap.data() : null; emit();
    }, () => { /* antes da migração/regras novas: segue sem os dados privados */ });
    return () => { offPub(); offPriv(); };
  },

  // Admin: pedidos aguardando, em tempo real (é o que acende o aviso
  // na tela inicial assim que um aluno clica em "Solicitar acesso").
  subscribePendingAccess: (onChange: (users: UserSession[]) => void): (() => void) => {
    const q = query(collection(db, 'users'), where('accessStatus', '==', 'pending'));
    return onSnapshot(q, (snap) => {
      onChange(snap.docs.map(d => d.data() as UserSession).sort((a, b) => (a.accessRequestedAt || 0) - (b.accessRequestedAt || 0)));
    }, (err) => { console.warn('Erro ao acompanhar pedidos de acesso:', err); onChange([]); });
  },

  // Chamada genérica à function admin-access.
  _adminCall: async (payload: Record<string, unknown>): Promise<any> => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error('Sua sessão expirou. Faça login novamente.');
    const res = await fetch(ADMIN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      throw new Error(e.error || `Erro ${res.status}`);
    }
    return res.json();
  },

  admin_decideAccess: async (userId: string, decision: 'approve' | 'reject' | 'block' | 'unblock', opts: { accessType?: AccessType; reason?: string } = {}): Promise<{ accessStatus: AccessStatus; authSynced: boolean }> =>
    api._adminCall({ action: 'decide', userId, decision, ...opts }),

  admin_setPro: async (userId: string, isPro: boolean): Promise<void> => { await api._adminCall({ action: 'setPro', userId, isPro }); },

  // Recomeço das Freedom Coins: 'simular' não grava nada; 'zerar' e
  // 'desfazer' exigem a palavra de confirmação (ZERAR / DESFAZER).
  admin_frRecomeco: async (action: 'simular' | 'zerar' | 'desfazer', confirmacao?: string): Promise<any> => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error('Sua sessão expirou. Faça login novamente.');
    const res = await fetch(FR_RECOMECO_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ action, confirmacao }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Erro ${res.status}`);
    return data;
  },

  admin_setAccessType: async (userId: string, accessType: AccessType): Promise<void> => { await api._adminCall({ action: 'setAccessType', userId, accessType }); },

  admin_getAccessLog: async (): Promise<AccessLogEntry[]> => {
    try {
      const snap = await getDocs(collection(db, 'access_log'));
      return snap.docs.map(d => d.data() as AccessLogEntry).sort((a, b) => b.at - a.at).slice(0, 100);
    } catch (e) { console.warn('Erro ao ler o registro de acessos:', e); return []; }
  },

  // ── Dados de uso para os dashboards ───────────────────────────
  // Filtro por UM campo só (startedAt / date): usa o índice automático
  // do Firestore, sem precisar criar índice composto no console.
  admin_getSessionsSince: async (since: number): Promise<any[]> => {
    const snap = await getDocs(query(collection(db, 'sessions'), where('startedAt', '>=', since)));
    return snap.docs.map(d => d.data());
  },

  admin_getHistorySince: async (since: number): Promise<any[]> => {
    const snap = await getDocs(query(collection(db, 'history'), where('date', '>=', since)));
    // Duelos gravam no histórico (é de lá que sai o Hall da Fama), mas
    // não são exercícios: ficam fora das contas do painel.
    return snap.docs.map(d => d.data()).filter((h: any) => h.type !== 'duel' && h.type !== 'game');
  },

  admin_getUserSessions: async (userId: string): Promise<any[]> => {
    const snap = await getDocs(query(collection(db, 'sessions'), where('userId', '==', userId)));
    return snap.docs.map(d => d.data()).sort((a: any, b: any) => b.startedAt - a.startedAt);
  },

  // XP/FR$ agora são ajustados no servidor, em transação e sem deixar
  // o saldo negativo (antes era ler-modificar-gravar no navegador).
  admin_updateUserGamification: async (userId: string, xpDelta: number, frDelta: number): Promise<void> => {
    await api._adminCall({ action: 'adjust', userId, xpDelta, frDelta });
  },

  // Mensagem do admin para o aluno. Grava SÓ o campo notifications
  // (updateDoc) em vez de regravar o documento inteiro — regravar
  // tudo podia apagar XP ganho naquele mesmo segundo.
  admin_sendNotification: async (userId: string, message: string): Promise<void> => {
    // Avisos ficam no documento privado (só o aluno e o admin leem).
    const privRef = doc(db, 'users_private', userId);
    const [privSnap, pubSnap] = await Promise.all([getDoc(privRef), getDoc(doc(db, 'users', userId))]);
    if (!pubSnap.exists()) throw new Error('Aluno não encontrado.');
    const atual = (privSnap.exists() ? privSnap.data().notifications : (pubSnap.data() as UserSession).notifications) || [];
    const next = [{ id: crypto.randomUUID(), message, date: Date.now(), read: false, sender: 'Admin Freedom' }, ...atual.slice(0, 49)];
    await setDoc(privRef, clean({ notifications: next, updatedAt: Date.now() }), { merge: true });
  },

  markNotificationRead: async (userId: string, notificationId: string): Promise<void> => {
    // Antes da migração dos dados pessoais, os avisos ainda estão no
    // documento público; depois, no privado.
    const privSnap = await getDoc(doc(db, 'users_private', userId)).catch(() => null);
    const alvo = privSnap && privSnap.exists() ? privSnap : await getDoc(doc(db, 'users', userId));
    if (!alvo.exists()) return;
    const list = ((alvo.data() as any).notifications || []) as AdminNotification[];
    if (!list.some(n => n.id === notificationId && !n.read)) return;
    await updateDoc(alvo.ref, { notifications: clean(list.map(n => n.id === notificationId ? { ...n, read: true } : n)) });
  },

  // Salva SÓ os campos do perfil. Antes regravava o documento inteiro
  // (inclusive saldo e XP que estavam na memória da tela): se um prêmio
  // de duelo ou um pote de aposta caísse enquanto o aluno editava o
  // perfil, o salvamento apagava o prêmio.
  saveUser: async (user: UserSession) => {
    // O servidor confere @usuário (único), e-mail (troca também no login)
    // e grava os dados pessoais no documento privado.
    await accountCall('updateProfile', {
      username: user.username, fullName: user.fullName, userName: user.userName,
      age: user.age, gender: user.gender, email: user.email,
      profilePhoto: user.profilePhoto ?? null, guide: user.guide,
    });
  },

  updateGuide: async (userId: string, guide: GuideCharacter): Promise<void> => {
    await accountCall('updateProfile', { guide });
  },

  // ── Conta +1 exercício do dia (no servidor) ────────────────────
  // O servidor também confere a cota (8 + pacotes extras de hoje):
  // quem pulasse a conferência da tela pelo DevTools é barrado aqui.
  incrementActivityCount: async (userId: string): Promise<number> => {
    const r = await accountCall('countActivity');
    return r.count;
  },

  incrementChatCount: async (userId: string): Promise<number> => {
    const r = await accountCall('countChat');
    return r.count;
  },

  // ── completeActivity: concede XP/moedas pelo SERVIDOR ────────
  // O cálculo do XP (a partir da nota), a regra "só na 1ª vez"
  // (repetição pelo botão Refazer ou pela aba Histórico = 0 XP) e
  // o teto diário geral (1.000 XP e FR$ 10) são aplicados na function award-activity,
  // com Admin SDK — o aluno NÃO consegue forjar pontos. O cliente
  // só envia o resultado e a identidade dele vem do token de login.
  completeActivity: async (
    input: { level: Level; theme: Theme; topic: string; type: 'quiz' | 'writing'; score: number; total: number; journey?: JourneyContext | null; christmas?: { day: number; slot: number } | null }
  ): Promise<{ totalXp: number; xpGained: number; frGained: number; totalFr: number; isRepeat: boolean; dailyCapped?: boolean; dailyCapReached?: boolean; dailyXp?: number; record: ActivityRecord; pct?: number; journeyProgressSaved?: boolean; christmas?: XmasCompletion | null }> => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error('Sua sessão expirou. Faça login novamente.');
    const res = await fetch(AWARD_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      throw new Error(e.error || `Erro ${res.status}`);
    }
    return res.json();
  },

  // ── Apuração do ranking: agora é 100% servidor ────────────────
  // updateXp / saveRankingSnapshot / sendRankingNotifications foram
  // removidos daqui. O XP é concedido por netlify/functions/
  // award-activity.js e o Top 3 de cada semana/mês é apurado por
  // ranking-snapshot-background.js, somando a coleção `history`.
  // Manter uma segunda versão no navegador só criava pódios
  // divergentes — e um aluno podia forjá-los.

  // ── Busca histórico de snapshots de ranking ───────────────────
  getRankingHistory: async (period: 'weekly' | 'monthly', limitCount: number = 12): Promise<RankingSnapshot[]> => {
    try {
      // Sem orderBy de propósito. Combinar where + orderBy exige um
      // índice composto no Firestore que nunca foi criado; a consulta
      // falhava, o catch abaixo devolvia [] e o Hall da Fama aparecia
      // vazio mesmo com os dados gravados. Filtrar por período usa o
      // índice automático de campo único, e a ordenação sai aqui — são
      // poucas dezenas de documentos.
      const q = query(collection(db, 'ranking_snapshots'), where('period', '==', period));
      const snap = await getDocs(q);
      return snap.docs
        .map(d => d.data() as RankingSnapshot)
        .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0) || String(b.startDate).localeCompare(String(a.startDate)))
        .slice(0, limitCount);
    } catch (e) {
      console.error('Erro ao buscar histórico de ranking:', e);
      return [];
    }
  },

  // ── Leaderboard com XP real por período ──────────────────────
  getLeaderboardData: async (filter: LeaderboardFilter): Promise<{user: UserSession, periodXp: number, periodActivities: number}[]> => {
    const users = await api.admin_getAllUsers();
    
    return users
      // Fora do ranking: o admin e quem não está liberado (pedido
      // pendente, recusado ou bloqueado).
      .filter(u => u.username.toLowerCase() !== 'admin' && (u.accessStatus ?? 'approved') === 'approved' && u.accessType !== AccessType.CHALLENGE_ONLY)
      .map(u => {
        const { xp, activities } = periodXpOf(u, filter);
        return { user: u, periodXp: xp, periodActivities: activities };
      })
      .sort((a, b) => b.periodXp - a.periodXp || b.periodActivities - a.periodActivities);
  },

  savePlacementResult: async (userId: string, level: Level): Promise<UserSession> => {
    await accountCall('savePlacement', { level });
    const user = await api._readUser(userId);
    if (!user) throw new Error("User not found");
    return user;
  },

  // ══════════════════════════════════════════════════════════════
  // NIVELAMENTO POR HABILIDADE (Etapa 2 — camada de dados)
  // ══════════════════════════════════════════════════════════════

  // ── Ler as variações disponíveis de uma habilidade no trimestre ──
  // Retorna todas as variações (1-3) já geradas para a habilidade no
  // trimestre atual. O front usa isto para: (a) saber quantas já
  // existem, e (b) sortear uma para o aluno responder.
  getPlacementBankEntries: async (skill: PlacementSkill, quarterKey: string = getQuarterKey()): Promise<PlacementBankEntry[]> => {
    const q = query(
      collection(db, 'placement_bank'),
      where('skill', '==', skill),
      where('quarterKey', '==', quarterKey)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map(d => d.data() as PlacementBankEntry)
      .sort((a, b) => a.variation - b.variation);
  },

  // ── Sortear uma variação para o aluno responder ─────────────────
  // Entre as variações prontas, escolhe uma ao acaso. Se o trimestre
  // atual ainda não tem nenhuma (virada de trimestre), cai para o
  // trimestre anterior em vez de deixar o aluno esperando a geração.
  // Retorna null só quando não existe absolutamente nada.
  getRandomPlacementVariation: async (skill: PlacementSkill): Promise<PlacementBankEntry | null> => {
    let entries = await api.getPlacementBankEntries(skill);
    if (entries.length === 0) {
      entries = await api.getPlacementBankEntries(skill, getPreviousQuarterKey());
    }
    if (entries.length === 0) return null;
    const idx = Math.floor(Math.random() * entries.length);
    // Conserta "\n" literal gravado por gerações antigas (textFix.ts) e
    // embaralha as alternativas (provas antigas têm a certa sempre na A).
    return deepShuffleQuestions(deepFixEscapedText(entries[idx]));
  },

  // ── Verificar se o banco de uma habilidade precisa de mais variações ──
  // Regra de "preenchimento gradual": enquanto houver menos de 3
  // variações no trimestre, o próximo nivelamento daquela habilidade
  // deve gerar mais uma. Retorna o número da próxima variação a gerar
  // (1, 2 ou 3) ou null se as três já existem.
  getNextVariationToGenerate: async (skill: PlacementSkill): Promise<number | null> => {
    const entries = await api.getPlacementBankEntries(skill);
    if (entries.length >= PLACEMENT_VARIATIONS_PER_SKILL) return null;
    // A próxima variação é o menor número de 1..3 ainda ausente
    const existing = new Set(entries.map(e => e.variation));
    for (let v = 1; v <= PLACEMENT_VARIATIONS_PER_SKILL; v++) {
      if (!existing.has(v)) return v;
    }
    return null;
  },

  // ── Gravar uma variação no banco (chamada pela Background Function) ──
  // Escreve o conjunto de questões (ou o prompt de writing) no Firestore.
  // O ID é determinístico (skill_trimestre_variação), então regerar a
  // mesma variação sobrescreve em vez de duplicar. Na Etapa 3, quem
  // chama isto é a Background Function via Admin SDK; aqui deixamos a
  // função pronta para uso a partir do cliente também, se necessário.
  savePlacementBankEntry: async (entry: PlacementBankEntry): Promise<void> => {
    const id = entry.id || buildBankId(entry.skill, entry.quarterKey, entry.variation);
    const ref = doc(db, 'placement_bank', id);
    await setDoc(ref, clean({ ...entry, id }));
  },

  // ── Estado de nivelamento de uma habilidade para um usuário ─────
  // Retorna se o aluno pode fazer a habilidade de graça, se precisa
  // pagar (dentro do cooldown de 30 dias), e os dados do último
  // resultado. É o que o dashboard da Etapa 4 usa para pintar cada
  // habilidade em um dos três estados (nunca feita / paga / livre).
  getSkillPlacementStatus: (user: UserSession, skill: PlacementSkill): {
    state: 'never' | 'cooldown' | 'free_again';
    result: SkillPlacementResult | null;
    daysLeft: number;
    retakeCost: number;
  } => {
    const results = user.gamification.placementResults || {};
    const result = results[skill] || null;
    if (!result) {
      return { state: 'never', result: null, daysLeft: 0, retakeCost: 0 };
    }
    const daysSince = (Date.now() - result.completedAt) / (1000 * 60 * 60 * 24);
    if (daysSince >= PLACEMENT_SKILL_COOLDOWN_DAYS) {
      return { state: 'free_again', result, daysLeft: 0, retakeCost: 0 };
    }
    return {
      state: 'cooldown',
      result,
      daysLeft: Math.ceil(PLACEMENT_SKILL_COOLDOWN_DAYS - daysSince),
      retakeCost: PLACEMENT_RETAKE_COST,
    };
  },

  // ── Salvar o resultado de UMA habilidade ────────────────────────
  // Grava o nível atingido, pontuação e timestamp (base do cooldown).
  // Usa transação para não sobrescrever, por engano, resultados de
  // outras habilidades gravados quase ao mesmo tempo.
  saveSkillPlacementResult: async (
    userId: string,
    skill: PlacementSkill,
    result: SkillPlacementResult
  ): Promise<UserSession> => {
    await accountCall('savePlacement', { skill, result });
    const user = await api._readUser(userId);
    if (!user) throw new Error("Usuário não encontrado.");
    return user;
  },

  // ── Cobrar FR$10 para refazer uma habilidade (no servidor) ──────
  // O servidor confere o saldo e desconta numa transação: ou cobra, ou
  // nada muda. Saldo insuficiente volta como mensagem amigável.
  chargePlacementRetake: async (userId: string, skill: PlacementSkill): Promise<{ newBalance: number }> => {
    const r = await accountCall('payRetake', { skill });
    return { newBalance: r.newBalance };
  },

  // ── Comprar pacote extra de +8 exercícios para HOJE (no servidor) ──
  purchaseExtraDaily: async (userId: string): Promise<{ newBalance: number; user: UserSession }> => {
    const r = await accountCall('buyExtraDaily');
    const user = await api._readUser(userId);
    if (!user) throw new Error("Usuário não encontrado.");
    return { newBalance: r.newBalance, user };
  },

  getPlan: async (userId: string): Promise<StudyPlan | null> => {
    const snap = await getDoc(doc(db, 'plans', userId));
    return snap.exists() ? (snap.data() as StudyPlan) : null;
  },

  savePlan: async (userId: string, plan: StudyPlan): Promise<void> => {
    await setDoc(doc(db, 'plans', userId), clean(plan));
  },

  deletePlan: async (userId: string): Promise<void> => {
    await deleteDoc(doc(db, 'plans', userId));
  },

  getHistory: async (userId: string): Promise<ActivityRecord[]> => {
    const q = query(collection(db, 'history'), where('userId', '==', userId));
    const snap = await getDocs(q);
    // Duelos e games ficam fora de "Minhas atividades" (não dá para "Refazer" uma partida).
    return snap.docs.map(d => d.data() as ActivityRecord).filter(h => (h.type as string) !== 'duel' && (h.type as string) !== 'game').sort((a, b) => b.date - a.date);
  },

  saveActivity: async (userId: string, record: ActivityRecord): Promise<void> => {
    await setDoc(doc(db, 'history', record.id), clean({ ...record, userId }));
  },

  saveToActivityBank: async (level: Level, theme: Theme, subTopic: string, content: GeneratedContent): Promise<void> => {
    const bankRef = collection(db, 'bank');
    await addDoc(bankRef, clean({ level, theme, subTopic: subTopic.toLowerCase().trim(), content, createdAt: Date.now() }));
  },

  // ── Reaproveita uma atividade já gerada para o mesmo tópico ─────
  // minVariations: só reaproveita quando o banco JÁ tem pelo menos
  // esse número de versões diferentes do tópico. Enquanto tiver
  // menos, devolve null de propósito, para o app gerar uma versão
  // nova e ir acumulando variedade. Sem isso, a PRIMEIRA versão
  // gerada de cada tópico ficava sendo servida para sempre — foi o
  // que fez os mesmos personagens (Sarah, Mark, Leo) se repetirem.
  getRandomActivityFromBank: async (level: Level, theme: Theme, subTopic: string, minVariations = 1): Promise<any | null> => {
    const normalizedTopic = subTopic.toLowerCase().trim();
    const q = query(collection(db, 'bank'), where('level', '==', level), where('theme', '==', theme), where('subTopic', '==', normalizedTopic));
    const snap = await getDocs(q);
    const matches = snap.docs.map(d => d.data());
    if (matches.length < minVariations) return null;
    // Conserta "\n" literal gravado por gerações antigas (textFix.ts)
    return deepFixEscapedText(matches[Math.floor(Math.random() * matches.length)]);
  },

  cleanupExpiredActivities: async (): Promise<void> => {
    const cutoff = Date.now() - (90 * 24 * 60 * 60 * 1000);
    const q = query(collection(db, 'bank'), where('createdAt', '<', cutoff));
    const snap = await getDocs(q);
    snap.forEach(async (d) => await deleteDoc(doc(db, 'bank', d.id)));
  },

  getChallenges: async (): Promise<UserChallenge[]> => {
    const snap = await getDocs(collection(db, 'challenges'));
    const now = Date.now();
    // O encerramento e o vencedor são calculados aqui só para exibir.
    // Quem grava no banco é o servidor (award-activity), na próxima
    // atividade: o navegador não escreve mais nos desafios.
    return snap.docs.map(d => {
      const c = d.data() as UserChallenge;
      if (c.status === 'active' && now > c.endDate) {
        const participants = (c.participantIds || []).map(pid => ({ id: pid, xp: c.participantStats?.[pid]?.xpGained || 0 })).sort((a, b) => b.xp - a.xp);
        return { ...c, status: 'closed' as const, winnerId: c.winnerId || participants[0]?.id };
      }
      return c;
    });
  },

  // Cria o desafio ou responde ao convite (aceitar = a pessoa aparece
  // em participantIds; recusar = some de pendingInvites). O servidor
  // só aceita mudanças que dizem respeito a quem está pedindo.
  saveChallenge: async (challenge: UserChallenge): Promise<void> => {
    await accountCall('league', { challenge });
  },

  getMessages: async (userId: string): Promise<DirectMessage[]> => {
    const q1 = query(collection(db, 'messages'), where('senderId', '==', userId));
    const q2 = query(collection(db, 'messages'), where('receiverId', '==', userId));
    const [snap1, snap2] = await Promise.all([getDocs(q1), getDocs(q2)]);
    const msgsMap = new Map<string, DirectMessage>();
    snap1.forEach(d => msgsMap.set(d.id, d.data() as DirectMessage));
    snap2.forEach(d => msgsMap.set(d.id, d.data() as DirectMessage));
    return Array.from(msgsMap.values()).sort((a, b) => a.timestamp - b.timestamp);
  },

  sendMessage: async (msg: Omit<DirectMessage, 'id' | 'timestamp' | 'read'>): Promise<void> => {
    // Pelo servidor: ele confere bloqueio, idade e linguagem.
    await convivioApi.enviar(msg.receiverId, msg.text);
  },

  markMessagesRead: async (userId: string, otherId: string): Promise<void> => {
    const q = query(collection(db, 'messages'), where('senderId', '==', otherId), where('receiverId', '==', userId));
    const snap = await getDocs(q);
    snap.forEach(async (d) => await updateDoc(doc(db, 'messages', d.id), { read: true }));
  },

  // Seguir colegas: mexe no documento de DUAS pessoas, por isso passa
  // pelo servidor (antes qualquer aluno podia editar o perfil de outro).
  sendFollowRequest: async (fromId: string, toId: string): Promise<void> => {
    await accountCall('follow', { op: 'request', targetId: toId });
  },

  respondToFollowRequest: async (userId: string, requesterId: string, accept: boolean): Promise<void> => {
    await accountCall('follow', { op: accept ? 'accept' : 'reject', targetId: requesterId });
  },

  unfollow: async (userId: string, targetId: string): Promise<void> => {
    await accountCall('follow', { op: 'unfollow', targetId });
  },

  // Define de verdade uma senha provisória (Admin SDK, no servidor).
  // A versão antiga devolvia "true" sem fazer nada.
  admin_resetUserPassword: async (userId: string, newPassword: string): Promise<boolean> => {
    await api._adminCall({ action: 'setPassword', userId, password: newPassword });
    return true;
  },

  // ══════════════════════════════════════════════════════════════
  // JOURNEY TO FLUENCY
  // ══════════════════════════════════════════════════════════════

  // ── Progresso do aluno na trilha ──────────────────────────────
  // Documento journey_progress/{uid}, escrito SÓ pelo servidor
  // (award-activity). O cliente apenas lê: assim ninguém marca um
  // Step como concluído pelo DevTools para pular a fila.
  getJourneyProgress: async (userId: string): Promise<JourneyProgressDoc | null> => {
    try {
      const snap = await getDoc(doc(db, 'journey_progress', userId));
      return snap.exists() ? (snap.data() as JourneyProgressDoc) : null;
    } catch (e) {
      console.error('Erro ao ler progresso da jornada:', e);
      return null;
    }
  },

  // ── Busca (ou manda gerar) UM exercício da trilha ─────────────
  // A function devolve do banco compartilhado quando já existe —
  // é o que impede a plataforma de gastar créditos de IA de novo a
  // cada aluno. 'cached' diz qual dos dois casos aconteceu (útil
  // para o front mostrar "preparando" só quando é geração real).
  getJourneyExercise: async (
    journeyId: JourneyId, season: number, node: number, kind: JourneyKind
  ): Promise<{ content: GeneratedContent; cached: boolean }> => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error('Sua sessão expirou. Faça login novamente.');
    const res = await fetch(JOURNEY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ journeyId, season, node, kind }),
    });
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      throw new Error(e.error || `Erro ${res.status}`);
    }
    const data = await res.json();
    // Conserta "\n" literal em exercícios já gravados no journey_bank
    return { content: deepFixEscapedText(data.content as GeneratedContent), cached: !!data.cached };
  },

  // ══════════════════════════════════════════════════════════════
  // FRED EXPLICA — aulas de gramática na voz do Fred
  // ══════════════════════════════════════════════════════════════

  // Chamada genérica à function (todas as ações passam por aqui).
  _fredCall: async (payload: Record<string, unknown>): Promise<any> => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error('Sua sessão expirou. Faça login novamente.');
    const res = await fetch(FRED_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      throw new Error(e.error || `Erro ${res.status}`);
    }
    return res.json();
  },

  // Pede a aula. Se já existe, volta pronta; se não, o servidor manda
  // gerar e responde "generating" — aí o front acompanha o documento
  // em tempo real com subscribeFredLesson até ficar pronta.
  getFredLesson: async (id: string): Promise<{ status: LessonDocStatus; lesson?: FredLesson; progress?: LessonProgress | null; error?: string; model?: string | null }> => {
    const data = await api._fredCall({ action: 'get', id });
    if (data.lesson) data.lesson = deepFixEscapedText(data.lesson as FredLesson);
    return data;
  },

  // Escuta fred_lessons/{id}: quando a background function grava a
  // aula, o callback recebe o conteúdo sem o aluno precisar recarregar.
  // Devolve a função que cancela a escuta (chamar ao sair da tela).
  subscribeFredLesson: (
    id: string,
    onChange: (doc: { status: LessonDocStatus; lesson?: FredLesson; attempts?: number; model?: string } | null) => void
  ): (() => void) => {
    return onSnapshot(doc(db, 'fred_lessons', id), (snap) => {
      if (!snap.exists()) { onChange(null); return; }
      const d = snap.data() as any;
      onChange({
        status: d.status,
        lesson: d.content ? deepFixEscapedText(d.content as FredLesson) : undefined,
        attempts: d.attempts,
        model: d.model,
      });
    }, (err) => {
      console.error('Erro ao acompanhar a aula do Fred:', err);
      onChange(null);
    });
  },

  // Checkpoint final: o servidor corrige e dá o XP (uma vez por tema).
  completeFredLesson: async (id: string, answers: number[]): Promise<{
    score: number; total: number; pct: number; passed: boolean;
    xpGained: number; totalXp: number | null; alreadyCompleted: boolean; progress: LessonProgress;
  }> => api._fredCall({ action: 'complete', id, answers }),

  sendFredFeedback: async (id: string, vote: 'up' | 'down'): Promise<void> => {
    await api._fredCall({ action: 'feedback', id, vote });
  },

  // Admin: descarta a aula atual e gera outra.
  regenerateFredLesson: async (id: string): Promise<void> => {
    await api._fredCall({ action: 'regenerate', id });
  },

  // Progresso do aluno em todas as aulas (só leitura; quem grava é o servidor).
  getFredProgress: async (userId: string): Promise<FredProgressDoc | null> => {
    try {
      const snap = await getDoc(doc(db, 'fred_progress', userId));
      return snap.exists() ? (snap.data() as FredProgressDoc) : null;
    } catch (e) {
      console.error('Erro ao ler progresso do Fred explica:', e);
      return null;
    }
  },

  // Índice leve com os ids das aulas já prontas — para o catálogo
  // marcar "pronta" x "o Fred ainda vai preparar" sem baixar tudo.
  getFredReadyIndex: async (): Promise<Record<string, boolean>> => {
    try {
      const snap = await getDoc(doc(db, 'fred_meta', 'index'));
      return snap.exists() ? ((snap.data() as any).ready || {}) : {};
    } catch {
      return {};
    }
  },

  // Admin: lista de todas as aulas (status, modelo, feedback).
  listFredLessons: async (): Promise<Array<{ id: string; level: string; topic: string; status: string; model?: string; attempts?: number; lastError?: string | null; feedback?: { up: number; down: number }; generatedAt?: number }>> => {
    const snap = await getDocs(collection(db, 'fred_lessons'));
    return snap.docs.map(d => {
      const x = d.data() as any;
      return { id: d.id, level: x.level, topic: x.topic, status: x.status, model: x.model, attempts: x.attempts, lastError: x.lastError, feedback: x.feedback ? { up: x.feedback.up || 0, down: x.feedback.down || 0 } : undefined, generatedAt: x.generatedAt };
    });
  },
};
