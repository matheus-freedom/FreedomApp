// ============================================================
// Card do dia para o Instagram — regras e utilidades sem servidor
// ------------------------------------------------------------
// Separado de instaApi.ts para a prévia local usar sem o Firebase.
// As mesmas regras valem no servidor: netlify/functions/lib/insta-core.js.
// ============================================================
export const INSTA_ARROBA = '@instafreedom_';
export const INSTA_META = 3;      // exercícios para cumprir a meta do dia e liberar o card
export const INSTA_CHEIO = 10;    // a cota do dia: postar depois dela rende o bônus máximo
export const INSTA_TAXA = 0.3;    // 30% do XP e das moedas do dia

export type InstaStatusEnvio = 'pending' | 'approved' | 'rejected';
export interface InstaEnvio {
  id: string; day: string; week: string; status: InstaStatusEnvio; at: number; decidedAt: number | null;
  reason: string; exercises: number; bonusXp: number; bonusFr: number;
}
export interface InstaDia { day: string; exercises: number; xp: number; fr: number }
export interface InstaStatus {
  week: string; weekPost: InstaEnvio | null; lastDecided: InstaEnvio | null;
  today: InstaDia; yesterday: InstaDia;
  rules: { rate: number; min: number; full: number; instagram: string };
}
export interface InstaAdminEnvio extends InstaEnvio { uid: string; name: string; username: string; baseXp: number; baseFr: number }

/** 30% do XP e das moedas (mesma conta do servidor, para mostrar a estimativa). */
export const bonusEstimado = (xp: number, fr: number) => ({
  xp: Math.round(Math.max(0, xp) * INSTA_TAXA),
  fr: Math.round(Math.max(0, fr) * INSTA_TAXA * 100) / 100,
});

// Comprime o print do story no navegador (JPEG, lado maior ≤ 1080 px).
// Um print de celular cru tem 2 a 5 MB; assim fica com 150-300 KB, cabe
// no banco e ainda dá para o admin ler o @ marcado.
export const comprimirPrint = (file: File, maxSide = 1080, quality = 0.72): Promise<string> =>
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
