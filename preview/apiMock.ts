// Mock da API para o preview visual (não vai para o repositório).
import lesson from './lesson.json';
const progress = { lessons: { 'A1_verbo-to-be-presente': { openedAt: Date.now() - 100000 }, 'A1_simple-present': { completedAt: Date.now(), bestPct: 80, openedAt: 1 } } };
export const api: any = {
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
  getLeaderboardData: async () => [],
  isUsernameTaken: async () => false,
};
