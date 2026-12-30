// ============================================================
// Fred explica: vocabulário — chamadas à function fred-vocab
// ------------------------------------------------------------
// get: a aula pronta ou "generating" (o app pergunta de novo a cada
// poucos segundos); complete: o servidor corrige o quiz final e dá o XP.
// ============================================================
import { auth } from './firebase';
import { deepFixEscapedText } from '../textFix';
import type { VocabLesson } from '../vocab';

const ENDPOINT = import.meta.env.DEV
  ? 'http://localhost:8888/.netlify/functions/fred-vocab'
  : '/.netlify/functions/fred-vocab';

export interface VocabProgress { openedAt?: number; attempts?: number; bestPct?: number; lastPct?: number; completedAt?: number; xpAwarded?: number }
export type VocabGet =
  | { status: 'ready'; id: string; lesson: VocabLesson; progress: VocabProgress | null }
  | { status: 'generating'; id: string }
  | { status: 'failed'; id: string; error: string };
export interface VocabResultado {
  score: number; total: number; pct: number; passed: boolean;
  xpGained: number; totalXp: number | null; alreadyCompleted: boolean; dailyCapped?: boolean; progress: VocabProgress;
}

const call = async <T = any>(payload: Record<string, unknown>): Promise<T> => {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Sua sessão expirou. Faça login novamente.');
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  }).catch(() => { throw new Error('Sem conexão com o servidor. Confira sua internet e tente de novo.'); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erro ${res.status}`);
  return data as T;
};

export const fredVocabApi = {
  get: async (id: string): Promise<VocabGet> => {
    const r = await call<VocabGet>({ action: 'get', id });
    if (r.status === 'ready') r.lesson = deepFixEscapedText(r.lesson) as VocabLesson;
    return r;
  },
  complete: (id: string, answers: number[]) => call<VocabResultado>({ action: 'complete', id, answers }),
  regenerate: (id: string) => call<{ status: string }>({ action: 'regenerate', id }),
};
