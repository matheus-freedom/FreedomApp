// Mock da API para o preview visual (não vai para o repositório).
import lesson from './lesson.json';
const progress = { lessons: { 'A1_verbo-to-be-presente': { openedAt: Date.now() - 100000 }, 'A1_simple-present': { completedAt: Date.now(), bestPct: 80, openedAt: 1 } } };
let __frEstado: any = null;
// Ligas de exemplo (aba Games > Liga em Grupo). Usuário da prévia dos Games = 'me'.
const __dia = 86400000;
const __info = { me: { username: '@matheus', name: 'Matheus', photo: null }, bia: { username: '@bia.bot', name: 'Bia', photo: null }, leo: { username: '@leo.bot', name: 'Leo', photo: null }, carla: { username: '@carla.bot', name: 'Carla', photo: null } };
let __ligas: any[] = [
  { id: 'liga-turma-terca', name: 'Turma de terça', creatorId: 'bia', participantIds: ['bia', 'me', 'leo'], pendingInvites: ['carla'], startDate: Date.now() - 3 * __dia, endDate: Date.now() + 4 * __dia, durationDays: 7, focus: 'Gramática', rules: 'Quem perder paga o café', status: 'active', participantStats: { bia: { xpGained: 1240, activitiesDone: 14 }, me: { xpGained: 980, activitiesDone: 11 }, leo: { xpGained: 610, activitiesDone: 7 } }, info: __info },
  { id: 'liga-ferias', name: 'Férias sem parar', creatorId: 'carla', participantIds: ['carla', 'leo'], pendingInvites: ['me'], startDate: Date.now() - __dia, endDate: Date.now() + 13 * __dia, durationDays: 14, focus: 'Geral', rules: '', status: 'active', participantStats: { carla: { xpGained: 300, activitiesDone: 3 }, leo: { xpGained: 120, activitiesDone: 1 } }, info: __info },
  { id: 'liga-novembro', name: 'Desafio de novembro', creatorId: 'me', participantIds: ['me', 'bia', 'leo'], pendingInvites: [], startDate: Date.now() - 40 * __dia, endDate: Date.now() - 10 * __dia, durationDays: 30, focus: 'Business', rules: '', status: 'closed', participantStats: { me: { xpGained: 5200, activitiesDone: 60 }, bia: { xpGained: 6100, activitiesDone: 70 }, leo: { xpGained: 2000, activitiesDone: 20 } }, info: __info },
];
export const api: any = {
  getChallenges: async () => JSON.parse(JSON.stringify(__ligas)),
  saveChallenge: async (c: any) => {
    await new Promise(r => setTimeout(r, 300));
    const atual = __ligas.find(l => l.id === c.id);
    if (!atual) {
      __ligas.push({ ...c, participantIds: ['me'], participantStats: { me: { xpGained: 0, activitiesDone: 0 } }, info: { me: __info.me, ...Object.fromEntries((c.pendingInvites || []).map((u: string) => [u, (__info as any)[u] || { username: '@' + u, photo: null }])) } });
      return;
    }
    atual.pendingInvites = (atual.pendingInvites || []).filter((u: string) => u !== 'me');
    if ((c.participantIds || []).includes('me')) { atual.participantIds = [...atual.participantIds, 'me']; atual.participantStats.me = { xpGained: 0, activitiesDone: 0 }; }
  },
  // Recomeço das Freedom Coins (aba Moedas e prêmios do admin)
  admin_frRecomeco: async (action: string, confirmacao?: string) => {
    await new Promise(r => setTimeout(r, 400));
    const base = { alunosComSaldo: __frEstado?.status === 'feito' ? 0 : 47, totalFr: __frEstado?.status === 'feito' ? 0 : 1283.4, maiorSaldo: __frEstado?.status === 'feito' ? 0 : 212.5, duelosComAposta: __frEstado?.status === 'feito' ? 0 : 3, frEmApostas: __frEstado?.status === 'feito' ? 0 : 16, totalContas: 61 };
    if (action === 'simular') return { ...base, estado: __frEstado };
    if (action === 'zerar' && confirmacao === 'ZERAR') { __frEstado = { status: 'feito', feitoEm: Date.now(), alunos: 47, totalFr: 1283.4, duelos: 3 }; return { jaFeito: false, estado: __frEstado }; }
    if (action === 'desfazer' && confirmacao === 'DESFAZER') { __frEstado = { ...__frEstado, status: 'desfeito', desfeitoEm: Date.now(), devolvidos: 47, totalDevolvido: 1283.4 }; return { estado: __frEstado }; }
    throw new Error('Confirmação errada');
  },
  // v2: progresso de exemplo na Freedom Journey (season B1, step 7, 3 de 5 feitos)
  getJourneyProgress: async () => ({
    activeJourney: 'freedom',
    journeys: {
      freedom: { startedAt: Date.now() - 30 * 864e5, nodes: Object.fromEntries([...Array(8).keys()].map(i => [`s2_n${i}`, { exercises: i < 7 ? { grammar: { bestPct: 90 }, vocabulary: { bestPct: 80 }, reading: { bestPct: 80 }, listening: { bestPct: 70 }, writing: { bestPct: 75 } } : { grammar: { bestPct: 90 }, vocabulary: { bestPct: 80 }, reading: { bestPct: 70 } } }])) },
      business: { startedAt: Date.now() - 9 * 864e5, nodes: { s1_n0: { exercises: { grammar: { bestPct: 80 } } } } },
    },
  }),
  getFredProgress: async () => progress,
  getFredReadyIndex: async () => ({ 'A1_verbo-to-be-presente': true, 'A1_simple-present': true, 'A1_present-continuous': true }),
  getFredLesson: async (id: string) => {
    if (id === 'A1_will') return { status: 'generating' };
    return { status: 'ready', lesson, progress: null };
  },
  subscribeFredLesson: () => () => {},
  completeFredLesson: async (_id: string, answers: number[]) => {
    const score = (lesson as any).finalQuiz.filter((q: any, i: number) => q.correctIndex === answers[i]).length;
    const pct = Math.round(score / 5 * 100);
    return { score, total: 5, pct, passed: pct >= 60, xpGained: pct >= 60 ? 40 : 0, totalXp: 1040, alreadyCompleted: false, progress: {} };
  },
  sendFredFeedback: async () => {},
  listFredLessons: async () => [],
  // Christmas preview: tela inicial e login
  getLeaderboardData: async (f: string) => {
    await new Promise(r => setTimeout(r, 250));
    const nomes = [['Júlia Martins', 3960], ['Pedro Alves', 3120], ['Marina Costa', 2750], ['Rafael Lima', 2690], ['Beatriz Rocha', 2610], ['Lucas Prado', 2480], ['Ana Souza', 2340], ['Caio Nunes', 1980], ['Lia Duarte', 1500], ['Rita Gomes', 0]];
    const fator = f === 'Weekly' ? 0.22 : f === 'Annual' ? 6.5 : f === 'AllTime' ? 9 : 1;
    return nomes.map(([n, xp], i) => ({ user: { userId: n === 'Ana Souza' ? 'u1' : 'x' + i, username: 'x' + i, userName: (n as string).split(' ')[0], fullName: n, gamification: {} }, periodXp: Math.round((xp as number) * fator), periodActivities: 10 - i }));
  },
  isUsernameTaken: async () => false,
  getMessages: async () => [{ receiverId: 'u1', read: false }],
  checkUsername: async (u: string) => ({ available: !u.includes('ana') }),
  login: async () => { await new Promise(r => setTimeout(r, 500)); throw new Error('Usuário ou senha incorretos.'); },
  requestPasswordReset: async () => ({ success: true }),
};

// v2: XP do aluno no período (versão simples para a prévia)
export const periodXpOf = (u: any, f: string) => ({ xp: Math.round(2340 * (f === 'Weekly' ? 0.22 : f === 'Annual' ? 6.5 : f === 'AllTime' ? 9 : 1)), activities: 4 });
