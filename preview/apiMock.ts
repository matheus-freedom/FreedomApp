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
    activeJourney: (new URLSearchParams(location.search).get('jornada') as any) || 'freedom',
    journeys: {
      freedom: { startedAt: Date.now() - 30 * 864e5, nodes: { s0_n2: { exercises: new URLSearchParams(location.search).get('completo') ? { grammar: { bestPct: 90 }, vocabulary: { bestPct: 80 }, reading: { bestPct: 80 }, listening: { bestPct: 70 }, writing: { bestPct: 75 } } : { grammar: { bestPct: 90 }, vocabulary: { bestPct: 80 } } }, ...Object.fromEntries([...Array(8).keys()].map(i => [`s2_n${i}`, { exercises: i < 7 ? { grammar: { bestPct: 90 }, vocabulary: { bestPct: 80 }, reading: { bestPct: 80 }, listening: { bestPct: 70 }, writing: { bestPct: 75 } } : { grammar: { bestPct: 90 }, vocabulary: { bestPct: 80 }, reading: { bestPct: 70 } } }])) } },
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

// ── Telas redesenhadas em 29/12 (Nivelamento, Hall da Fama, Mensagens, admin) ──
const __agora = Date.now();
const __pessoas: any[] = [
  { userId: 'u1', username: '@ana.souza', fullName: 'Ana Souza', userName: 'Ana', profilePhoto: '', gamification: { xp: 2340, streak: 12 } },
  { userId: 'u2', username: '@julia.m', fullName: 'Júlia Martins', userName: 'Júlia', profilePhoto: '', gamification: { xp: 3960, streak: 30 } },
  { userId: 'u3', username: '@pedro.alves', fullName: 'Pedro Alves', userName: 'Pedro', profilePhoto: '', gamification: { xp: 3120, streak: 4 } },
  { userId: 'u4', username: '@marina.c', fullName: 'Marina Costa', userName: 'Marina', profilePhoto: '', gamification: { xp: 2750, streak: 9 } },
  { userId: 'u5', username: '@rafa.lima', fullName: 'Rafael Lima', userName: 'Rafael', profilePhoto: '', gamification: { xp: 2690, streak: 0 } },
];
let __msgs: any[] = [
  { id: 'm1', senderId: 'u2', receiverId: 'u1', text: 'Oi Ana! Bora fazer o duelo de hoje?', timestamp: __agora - 26 * 3600e3, read: true },
  { id: 'm2', senderId: 'u1', receiverId: 'u2', text: 'Bora! Só termino o exercício de listening.', timestamp: __agora - 25.8 * 3600e3, read: true },
  { id: 'm3', senderId: 'u2', receiverId: 'u1', text: 'Combinado. Try to beat me this time 😄', timestamp: __agora - 40 * 60e3, read: false },
  { id: 'm4', senderId: 'u3', receiverId: 'u1', text: 'Você entendeu a diferença entre for e since?', timestamp: __agora - 3 * 864e5, read: true },
  { id: 'm5', senderId: 'u1', receiverId: 'u3', text: 'Entendi com o Fred explica! For é duração, since é o ponto de partida.', timestamp: __agora - 3 * 864e5 + 600e3, read: true },
];
const __q = (lvl: string, n: number, reading = false) => Array.from({ length: 10 }, (_, i) => ({
  level: lvl, question: reading ? `Why did Marina start working at a coworking space? (${lvl} · ${i + 1})` : `She ____ to work by bus every day. (${lvl} · ${i + 1})`,
  questionPT: reading ? 'Por que a Marina começou a trabalhar num coworking?' : 'Ela vai ao trabalho de ônibus todos os dias.',
  options: reading ? ['She missed talking to people.', 'Her apartment was too noisy.', 'Her boss asked her to.', 'The internet at home was slow.'] : ['goes', 'go', 'going', 'is go'],
  correctAnswerIndex: 0, readingText: reading ? "Last year, Marina started working from home three days a week. At first, she loved it: no traffic and more time with her dog, Pipoca.\n\nAfter a few months, she noticed that some days the only person she talked to was the delivery guy. Now she spends her Wednesdays at a coworking space near her apartment." : undefined, n,
}));
Object.assign(api, {
  getSkillPlacementStatus: (user: any, skill: string) => {
    const r = (user.gamification.placementResults || {})[skill] || null;
    if (!r) return { state: 'never', result: null, daysLeft: 0, retakeCost: 0 };
    const dias = (Date.now() - r.completedAt) / 864e5;
    return dias >= 30 ? { state: 'free_again', result: r, daysLeft: 0, retakeCost: 0 } : { state: 'cooldown', result: r, daysLeft: Math.ceil(30 - dias), retakeCost: 10 };
  },
  chargePlacementRetake: async () => { await new Promise(r => setTimeout(r, 700)); return { newBalance: 64.3 }; },
  getRandomPlacementVariation: async (skill: string) => {
    await new Promise(r => setTimeout(r, 600));
    if (skill === 'writing') return { writingPromptPT: 'Conte como foi o seu último fim de semana: onde você foi, com quem e o que mais gostou.', writingPrompt: 'Tell us about your last weekend: where you went, who you were with and what you liked the most.' };
    const lv = ['A1', 'A2', 'B1', 'B2', 'C1'];
    return { questions: lv.flatMap((l, k) => __q(l, k, skill === 'reading')), levelAudios: skill === 'listening' ? Object.fromEntries(lv.map(l => [l, '/sons/teste.mp3'])) : undefined };
  },
  getNextVariationToGenerate: async () => null,
  getRankingHistory: async (period: string) => {
    await new Promise(r => setTimeout(r, 300));
    const meses = ['Dezembro 2026', 'Novembro 2026', 'Outubro 2026'];
    const semanas = ['Semana 52/2026', 'Semana 51/2026', 'Semana 50/2026', 'Semana 49/2026'];
    return (period === 'monthly' ? meses : semanas).map((label, i) => ({
      id: label, period, label, startDate: '', endDate: '', savedAt: __agora - (i + 1) * (period === 'monthly' ? 30 : 7) * 864e5,
      top3: [__pessoas[(i + 1) % 5], __pessoas[(i + 2) % 5], __pessoas[(i + 3) % 5]].map((p, k) => ({ userId: p.userId, username: p.username, fullName: p.fullName, profilePhoto: '', position: k + 1, xp: Math.round((period === 'monthly' ? 4200 : 980) * (1 - k * 0.18) * (1 - i * 0.05)), activitiesCount: 40 - k * 7 - i * 2 })),
    }));
  },
  getMessages: async () => JSON.parse(JSON.stringify(__msgs)),
  admin_getAllUsers: async () => JSON.parse(JSON.stringify(__pessoas)),
  markMessagesRead: async () => {},
  sendMessage: async (m: any) => { __msgs.push({ ...m, id: 'm' + (__msgs.length + 1), timestamp: Date.now(), read: false }); },
  subscribeToUser: () => () => {},
  requestAccess: async () => { await new Promise(r => setTimeout(r, 500)); },
  uploadProfilePhoto: async () => '',
  updateGuide: async () => {},
  saveUser: async () => {},
  respondToFollowRequest: async () => {},
  admin_getAllPlans: async () => ({}),
  admin_getSessionsSince: async () => Array.from({ length: 160 }, (_, i) => ({ userId: __pessoas[i % 5].userId, startedAt: __agora - (i * 7.3 % 30) * 864e5 - (i % 13) * 3600e3, lastSeenAt: __agora - (i * 7.3 % 30) * 864e5 - (i % 13) * 3600e3 + 900e3, durationSec: 900, screens: { quiz: 4 } })),
  admin_getHistorySince: async () => Array.from({ length: 120 }, (_, i) => ({ userId: __pessoas[i % 5].userId, date: __agora - (i * 5.1 % 30) * 864e5, theme: ['Gramática', 'Vocabulário', 'Reading', 'Listening', 'Escrita'][i % 5], level: 'B1', score: 6 + (i % 5), total: 10, xpGained: 60, topic: 'Present perfect' })),
  subscribePendingAccess: (cb: any) => {
    const n = Number(new URLSearchParams(location.search).get('pedidos') || 0);
    const gente = [
      { userId: 'p1', fullName: 'Beatriz Lima', username: '@bia.lima', email: 'bia.lima@gmail.com', accessRequestedAt: Date.now() - 40 * 60000 },
      { userId: 'p2', fullName: 'Carlos Eduardo Ramos', username: '@cadu', email: 'carlos.ramos@empresa.com.br', accessRequestedAt: Date.now() - 26 * 3600000 },
      { userId: 'p3', fullName: 'Júlia Martins', username: '@juliam', email: 'juliamartins@hotmail.com', accessRequestedAt: Date.now() - 3 * 86400000 },
      { userId: 'p4', fullName: 'Rafael Souza', username: '@rafa', email: 'rafa@gmail.com', accessRequestedAt: Date.now() - 4 * 86400000 },
    ];
    cb(gente.slice(0, n)); return () => {};
  },
});

// v2: XP do aluno no período (versão simples para a prévia)
export const periodXpOf = (u: any, f: string) => ({ xp: Math.round(2340 * (f === 'Weekly' ? 0.22 : f === 'Annual' ? 6.5 : f === 'AllTime' ? 9 : 1)), activities: 4 });
