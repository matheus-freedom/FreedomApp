// ============================================================
// FREEDOMAPP — services/christmasApi
// ------------------------------------------------------------
// Conversa do app com a function "christmas" (Christmas Challenge).
// Prazo, corações e sorteio são decididos no servidor; a tela só
// mostra o que ele responde. Ver netlify/functions/christmas.js.
// ============================================================

import { auth } from './firebase';
import { GeneratedContent, Level } from '../types';
import { deepFixEscapedText } from '../textFix';

const ENDPOINT = import.meta.env.DEV
  ? 'http://localhost:8888/.netlify/functions/christmas'
  : '/.netlify/functions/christmas';

export type XmasTheme = 'work' | 'travel' | 'general' | 'kids';
export type XmasKind = 'grammar' | 'vocabulary' | 'reading' | 'listening' | 'writing';
export type XmasDayState = 'locked' | 'open' | 'done' | 'late' | 'grace' | 'missed';

export const XMAS_THEMES: { id: XmasTheme; label: string; emoji: string; text: string }[] = [
  { id: 'general', label: 'Inglês geral', emoji: '🌎', text: 'Vida real, cultura, curiosidades e o dia a dia pelo mundo.' },
  { id: 'work', label: 'Para o trabalho', emoji: '💼', text: 'Situações profissionais de verdade — de hospital a startup.' },
  { id: 'travel', label: 'Para viagens', emoji: '✈️', text: 'Aeroportos, hotéis, imprevistos e passeios no mundo todo.' },
  { id: 'kids', label: 'Para crianças', emoji: '🧸', text: 'Histórias e situações do universo infantil (7 a 12 anos).' },
];
export const XMAS_LEVELS: { id: Level; label: string }[] = [
  { id: 'A1' as Level, label: 'Iniciante' }, { id: 'A2' as Level, label: 'Básico' }, { id: 'B1' as Level, label: 'Interm.' },
  { id: 'B2' as Level, label: 'Avanç.' }, { id: 'C1' as Level, label: 'Fluente' },
];
export const XMAS_KIND_META: Record<XmasKind, { label: string; icon: string }> = {
  grammar: { label: 'Gramática', icon: '📐' },
  vocabulary: { label: 'Vocabulário', icon: '📚' },
  reading: { label: 'Leitura', icon: '📖' },
  listening: { label: 'Áudio', icon: '🎧' },
  writing: { label: 'Escrita', icon: '✍️' },
};
export const XMAS_INSTAGRAM = '@instafreedom_';

// Liga/desliga tudo o que o aluno vê do desafio: card na tela inicial,
// botão "Não sou aluno" no login e na tela de acesso, aviso de stories
// do admin. O desafio de 2026 terminou em 24/12, então fica desligado.
// O código, os dados e a aba 🎄 Christmas do painel admin continuam
// aqui: para uma próxima edição, basta trocar para true (e ajustar as
// datas em netlify/functions/lib/christmas-core.js).
export const CHRISTMAS_ACTIVE = false;

// Para onde vai quem não é aluno depois do desafio: o WhatsApp da Freedom.
export const FREEDOM_WHATSAPP_URL = 'https://wa.me/message/JZDOD5MBRXEAO1';

export interface XmasDay { day: number; state: XmasDayState; done: number; slotsDone: number[]; plan: XmasKind[] }
export interface XmasStatus {
  today: number; startMs: number; totalDays: number;
  misses: number; hearts: number; maxHearts: number;
  eliminated: boolean; finished: boolean; daysDone: number; playable: number[];
  days: XmasDay[]; stories: number; maxStories: number; entries: number; eligible: boolean;
}
export interface XmasStory { id: string; status: 'pending' | 'approved' | 'rejected'; at: number; decidedAt: number | null; reason: string }
export interface XmasStatusResponse {
  now: number; joined: boolean; settings: { level: Level; theme: XmasTheme } | null;
  status: XmasStatus; stories: XmasStory[]; isAdmin: boolean;
}
export interface XmasExerciseMeta { id: string; day: number; slot: number; kind: XmasKind; level: Level; theme: XmasTheme; topic: string; preview: boolean }
export interface XmasCompletion { saved: boolean; reason?: string; dayCompleted?: boolean; dayDone?: number; status?: XmasStatus }

// Contexto do exercício em andamento (vai junto ao App, ao rascunho
// e ao award-activity).
export interface ChristmasContext { day: number; slot: number; kind: XmasKind; preview?: boolean }

export interface XmasParticipantRow {
  uid: string; name: string; username: string; email: string; isGuest: boolean; level: Level; theme: XmasTheme; joinedAt: number;
  daysDone: number; hearts: number; misses: number; eliminated: boolean; storiesApproved: number; storiesPending: number; entries: number; todayDone: number;
}
export interface XmasAdminStory { id: string; uid: string; name: string; username: string; isGuest: boolean; status: XmasStory['status']; at: number; decidedAt: number | null; reason: string }

const call = async <T = any>(payload: Record<string, unknown>): Promise<T> => {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Sua sessão expirou. Faça login novamente.');
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erro ${res.status}`);
  return data as T;
};

// Comprime o print do story no navegador (JPEG, lado maior ≤ 1080px).
// Um print de celular cru tem 2-5 MB; assim fica com ~150-300 KB, cabe
// no banco e ainda dá para o admin ler o @ marcado.
export const compressImage = (file: File, maxSide = 1080, quality = 0.72): Promise<string> =>
  new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) { reject(new Error('Escolha uma imagem (o print do seu story).')); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) { reject(new Error('Não consegui ler a imagem.')); return; }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      let q = quality, out = canvas.toDataURL('image/jpeg', q);
      while (out.length > 850 * 1024 && q > 0.35) { q -= 0.1; out = canvas.toDataURL('image/jpeg', q); }
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Não consegui abrir essa imagem.')); };
    img.src = url;
  });

export const christmasApi = {
  status: () => call<XmasStatusResponse>({ action: 'status' }),
  join: (level: Level, theme: XmasTheme) => call<{ ok: true; settings: { level: Level; theme: XmasTheme }; status: XmasStatus }>({ action: 'join', level, theme }),
  settings: (level: Level, theme: XmasTheme) => call<{ ok: true; settings: { level: Level; theme: XmasTheme }; status: XmasStatus }>({ action: 'settings', level, theme }),
  exercise: async (day: number, slot: number, preview?: { level: Level; theme: XmasTheme }) => {
    const data = await call<{ content: GeneratedContent; cached: boolean; meta: XmasExerciseMeta }>({ action: 'exercise', day, slot, ...(preview ? { preview: true, ...preview } : {}) });
    return { ...data, content: deepFixEscapedText(data.content) };
  },
  submitStory: (image: string) => call<{ ok: true; story: XmasStory }>({ action: 'submitStory', image }),
  activateGuest: () => call<{ ok: true; accessStatus: string; accessType: string }>({ action: 'activateGuest' }),
  // Admin
  adminPending: () => call<{ pending: number }>({ action: 'adminPending' }),
  adminOverview: () => call<{ now: number; today: number; participants: XmasParticipantRow[]; bankPerDay: Record<string, number>; perDayTotal: number }>({ action: 'adminOverview' }),
  adminStories: (status: XmasStory['status']) => call<{ stories: XmasAdminStory[] }>({ action: 'adminStories', status }),
  adminStoryImage: (id: string) => call<{ id: string; image: string }>({ action: 'adminStoryImage', id }),
  adminDecideStory: (id: string, approve: boolean, reason?: string) => call<{ ok: true; status: XmasStory['status'] }>({ action: 'adminDecideStory', id, approve, reason }),
  adminPregen: (days: number[], allCombos = true) => call<{ ok: boolean; days: number[] }>({ action: 'adminPregen', days, allCombos }),
};

// "01/12" a partir do número do dia do desafio.
export const xmasDateLabel = (day: number) => `${String(day).padStart(2, '0')}/12`;
