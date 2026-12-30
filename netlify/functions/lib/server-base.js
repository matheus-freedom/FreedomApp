// ============================================================
// FREEDOMAPP — Base comum das functions (segurança)
// ------------------------------------------------------------
// Reúne o que toda function que fala com o banco precisa:
//   • Firebase Admin (mesmas variáveis de ambiente de sempre);
//   • cabeçalhos de CORS;
//   • conferência do login (ID token do Firebase) e do acesso;
//   • limite de tentativas (contra adivinhação de senha e abuso).
//
// POR QUE EXISTE: até dez/2026 cada function copiava esse trecho, e
// algumas simplesmente não conferiam o login (a do Gemini, por
// exemplo, atendia qualquer pessoa da internet). Ter uma base única
// deixa difícil esquecer a conferência numa function nova.
// ============================================================

const { initializeApp, getApps, cert } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");
const crypto = require("crypto");

const ALLOWED_ORIGINS = [
  "https://freedom.app.br",
  "https://www.freedom.app.br",
  "https://localhost", "capacitor://localhost", // app do Android e do iPhone
  "http://localhost:3000",
  "http://localhost:5173",
];

// Deploy Previews da Netlify (deploy-preview-12--webfreedom.netlify.app)
// também precisam chamar as functions do próprio endereço.
const isAllowedOrigin = (origin) =>
  ALLOWED_ORIGINS.includes(origin) || /^https:\/\/[a-z0-9-]+--webfreedom\.netlify\.app$/.test(origin || "");

const buildHeaders = (origin) => ({
  "Access-Control-Allow-Origin": isAllowedOrigin(origin) ? origin : ALLOWED_ORIGINS[0],
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
});

const hasFirebaseEnv = () =>
  !!(process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY);

const initFirebase = () => {
  if (getApps().length === 0) {
    initializeApp({
      credential: cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
      }),
    });
  }
  return { db: getFirestore(), auth: getAuth() };
};

const bearer = (event) =>
  String(event.headers.authorization || event.headers.Authorization || "").replace(/^Bearer\s+/i, "").trim();

// Erro com status HTTP, para as functions responderem sem try/catch em cada passo.
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Confere o token de login. A identidade do aluno SEMPRE vem daqui,
// nunca de um campo que o navegador mande.
const verifyCaller = async (auth, event) => {
  const token = bearer(event);
  if (!token) throw new HttpError(401, "Não autenticado.");
  try {
    // checkRevoked: quem foi bloqueado pelo admin perde a sessão na hora.
    return await auth.verifyIdToken(token, true);
  } catch {
    throw new HttpError(401, "Sessão inválida. Faça login novamente.");
  }
};

const isAdminDoc = (u) => !!u && (u.isAdmin === true || String(u.username || "").toLowerCase() === "admin");

// Mesmo critério do app: quem não tem o campo é aluno antigo, aprovado.
const isApproved = (u) => !!u && (u.accessStatus ?? "approved") === "approved";

// Login + documento + acesso liberado, numa chamada.
const requireUser = async (db, auth, event, { approved = true } = {}) => {
  const decoded = await verifyCaller(auth, event);
  const snap = await db.collection("users").doc(decoded.uid).get();
  if (!snap.exists) throw new HttpError(403, "Perfil não encontrado.");
  const user = snap.data();
  if (approved && !isApproved(user) && !isAdminDoc(user)) {
    throw new HttpError(403, "Seu acesso ainda não foi liberado.");
  }
  return { uid: decoded.uid, user, ref: snap.ref };
};

// IP de quem chamou (a Netlify informa no cabeçalho). Vira só um
// resumo (hash) antes de ir para o banco: não guardamos IPs.
const clientIp = (event) =>
  String(event.headers["x-nf-client-connection-ip"] || event.headers["x-forwarded-for"] || "").split(",")[0].trim() || "desconhecido";

const hashKey = (s) => crypto.createHash("sha256").update(String(s)).digest("hex").slice(0, 32);

// ── Limite de tentativas ──────────────────────────────────────
// Janela fixa guardada em rate_limits/{chave}. "check" diz se ainda
// pode; "hit" soma uma tentativa; "reset" limpa (ex.: login certo).
// Coleção sem nenhuma regra de acesso para o navegador: só o servidor vê.
const rateLimit = (db, rawKey, max, windowMs) => {
  const ref = db.collection("rate_limits").doc(hashKey(rawKey));
  const read = async () => {
    const snap = await ref.get();
    const d = snap.exists ? snap.data() : null;
    if (!d || Date.now() - (d.start || 0) > windowMs) return { count: 0, start: Date.now() };
    return d;
  };
  return {
    async check() {
      const d = await read();
      if (d.count >= max) {
        const minutos = Math.max(1, Math.ceil((d.start + windowMs - Date.now()) / 60000));
        throw new HttpError(429, `Muitas tentativas. Tente de novo em ${minutos} minuto${minutos > 1 ? "s" : ""}.`);
      }
    },
    async hit() {
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const d = snap.exists ? snap.data() : null;
        const fresh = !d || Date.now() - (d.start || 0) > windowMs;
        tx.set(ref, fresh
          ? { count: 1, start: Date.now(), expiresAt: Date.now() + windowMs }
          : { count: (d.count || 0) + 1, start: d.start, expiresAt: d.start + windowMs });
      });
    },
    async reset() { await ref.delete().catch(() => {}); },
  };
};

// Resposta padrão para as functions de ação.
const respond = (headers) => (statusCode, body) => ({ statusCode, headers, body: JSON.stringify(body) });

// Chave do dia (AAAA-MM-DD) no MESMO formato que o app usa em
// dailyLimit.ts (todayKey, em UTC). Os contadores diários (exercícios,
// pacote extra, perguntas ao Fred, ofensiva) são comparados no
// navegador com essa chave; se o servidor usasse outro fuso, das 21h
// à meia-noite o app e o servidor discordariam sobre "hoje".
const todayKey = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

module.exports = {
  ALLOWED_ORIGINS, isAllowedOrigin, buildHeaders, hasFirebaseEnv, initFirebase, FieldValue,
  bearer, HttpError, verifyCaller, isAdminDoc, isApproved, requireUser,
  clientIp, hashKey, rateLimit, respond, todayKey,
};
