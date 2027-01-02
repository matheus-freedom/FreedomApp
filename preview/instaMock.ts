// Prévia local: simula a function insta-bonus (sem servidor).
// ?n=  exercícios feitos hoje   ?st=pending|approved  envio da semana
import { INSTA_ARROBA } from '../services/instaRegras';
export * from '../services/instaRegras';

const qp = new URLSearchParams(location.search);
const n = Number(qp.get('n') || 3);
const st = qp.get('st');
const hoje = new Date().toISOString().slice(0, 10);
const envio = (status: any) => ({ id: 'e1', day: hoje, week: '2027-W01', status, at: Date.now() - 3600e3, decidedAt: status === 'approved' ? Date.now() : null, reason: '', exercises: n, bonusXp: Math.round(n * 82 * 0.3), bonusFr: Math.round(n * 0.82 * 0.3 * 100) / 100 });

export const instaApi = {
  status: async () => ({
    week: '2027-W01', weekPost: st ? envio(st) : null, lastDecided: null,
    today: { day: hoje, exercises: n, xp: n * 82, fr: Math.round(n * 0.82 * 100) / 100 },
    yesterday: { day: hoje, exercises: 0, xp: 0, fr: 0 },
    rules: { rate: 0.3, min: 3, full: 10, instagram: INSTA_ARROBA },
  }),
  enviar: async () => ({ ok: true as const, post: envio('pending') }),
  adminLista: async (status: any) => ({ posts: status === 'pending' ? [
    { ...envio('pending'), id: 'a1', uid: 'u1', name: 'Ana Souza', username: '@ana.souza', exercises: 10, baseXp: 940, baseFr: 9.4, bonusXp: 282, bonusFr: 2.82 },
    { ...envio('pending'), id: 'a2', uid: 'u2', name: 'Pedro Alves', username: '@pedro.alves', exercises: 4, baseXp: 310, baseFr: 3.1, bonusXp: 93, bonusFr: 0.93 },
  ] : [] }),
  adminImagem: async (id: string) => ({ id, image: '/v2/entrar-aula.webp' }),
  adminDecidir: async () => ({ ok: true as const, status: 'approved' as const }),
};
