// ============================================================
// Card do dia para o Instagram — chamadas à function insta-bonus
// ------------------------------------------------------------
// O aluno que fez a meta do dia (3+ exercícios) gera o card, posta
// nos stories marcando @instafreedom_ e envia o print. O admin aprova
// e o aluno ganha 30% do XP e das Freedom Coins daquele dia (uma vez
// por semana). Regras no servidor: netlify/functions/lib/insta-core.js.
// ============================================================
import { auth } from './firebase';

const ENDPOINT = import.meta.env.DEV
  ? 'http://localhost:8888/.netlify/functions/insta-bonus'
  : '/.netlify/functions/insta-bonus';

export * from './instaRegras';
import type { InstaEnvio, InstaStatus, InstaAdminEnvio, InstaStatusEnvio } from './instaRegras';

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

export const instaApi = {
  status: () => call<InstaStatus>({ action: 'status' }),
  enviar: (image: string, day: string) => call<{ ok: true; post: InstaEnvio }>({ action: 'submit', image, day }),
  adminLista: (status: InstaStatusEnvio) => call<{ posts: InstaAdminEnvio[] }>({ action: 'adminList', status }),
  adminImagem: (id: string) => call<{ id: string; image: string }>({ action: 'adminImage', id }),
  adminDecidir: (id: string, approve: boolean, reason?: string) => call<{ ok: true; status: InstaStatusEnvio }>({ action: 'adminDecide', id, approve, reason }),
};
