// ============================================================
// FREEDOMAPP — insta-bonus (Netlify Function)
// ------------------------------------------------------------
// Card do dia para o Instagram: o aluno que fez a meta do dia (3+
// exercícios) posta o card nos stories marcando @instafreedom_, envia
// o print aqui e, depois da aprovação do admin, ganha 30% do XP e das
// Freedom Coins daquele dia (uma vez por semana). Regras em
// lib/insta-core.js.
//
// Ações do aluno:
//   status   situação da semana e resumo de hoje e de ontem
//   submit   envia o print do story (fica pendente)
// Ações do admin:
//   adminList    envios por situação (sem a imagem, para a lista abrir rápido)
//   adminImage   a imagem de um envio
//   adminDecide  aprova (credita o bônus) ou recusa (com motivo)
//
// O bônus é creditado direto no perfil, FORA do teto diário de
// 1.000 XP / FR$ 10, e entra no histórico (tipo "bonus") para contar
// no ranking da semana e do mês.
// ============================================================

const {
  hasFirebaseEnv, initFirebase, buildHeaders, respond, HttpError, requireUser, isAdminDoc,
} = require("./lib/server-base");
const { randomUUID } = require("crypto");
const { weekKeyOf } = require("./lib/ranking-core");
const { addXpFr } = require("./lib/economy");
const core = require("./lib/insta-core");

const COL = "insta_posts";

const publicPost = (p) => p && ({
  id: p.id, day: p.day, week: p.week, status: p.status, at: p.at, decidedAt: p.decidedAt || null,
  reason: p.reason || "", exercises: p.exercises, bonusXp: p.bonusXp, bonusFr: p.bonusFr,
});
const adminRow = (p) => ({ ...publicPost(p), uid: p.uid, name: p.name || "", username: p.username || "", baseXp: p.baseXp, baseFr: p.baseFr });

const historyOf = async (db, uid) => (await db.collection("history").where("userId", "==", uid).get()).docs.map((d) => d.data());
const postsOf = async (db, uid) => (await db.collection(COL).where("uid", "==", uid).get()).docs.map((d) => d.data());

// Recado no documento privado do aluno (aparece como "Recado da Freedom").
const notify = async (db, uid, message) => {
  const pRef = db.collection("users_private").doc(uid);
  await db.runTransaction(async (tx) => {
    const p = await tx.get(pRef);
    const antigos = p.exists && Array.isArray(p.data().notifications) ? p.data().notifications : [];
    tx.set(pRef, { notifications: [{ id: randomUUID(), message, date: Date.now(), read: false, sender: "Freedom" }, ...antigos].slice(0, 50), updatedAt: Date.now() }, { merge: true });
  });
};

const fmtFr = (v) => `FR$ ${Number(v || 0).toFixed(2).replace(".", ",")}`;

const ACTIONS = {
  async status({ db, me }) {
    const now = Date.now();
    const week = weekKeyOf(now);
    const [records, posts] = await Promise.all([historyOf(db, me.uid), postsOf(db, me.uid)]);
    const [today, yesterday] = core.allowedDays(now);
    const weekPost = core.postOfWeek(posts, week);
    const lastDecided = posts.filter((p) => p.decidedAt).sort((a, b) => b.decidedAt - a.decidedAt)[0] || null;
    return {
      week, weekPost: publicPost(weekPost), lastDecided: publicPost(lastDecided),
      today: { day: today, ...core.summarizeDay(records, today) },
      yesterday: { day: yesterday, ...core.summarizeDay(records, yesterday) },
      rules: { rate: core.BONUS_RATE, min: core.MIN_EXERCISES, full: core.FULL_EXERCISES, instagram: core.INSTAGRAM },
    };
  },

  async submit({ db, me, body }) {
    const now = Date.now();
    const image = body.image;
    if (!core.validImage(image)) throw new HttpError(400, "Envie uma imagem (o print do seu story), de até uns 800 KB.");
    const day = String(body.day || "");
    if (!core.allowedDays(now).includes(day)) throw new HttpError(400, "Esse card já passou do prazo. Envie o print no mesmo dia ou no dia seguinte.");
    const week = weekKeyOf(now);
    const [records, posts] = await Promise.all([historyOf(db, me.uid), postsOf(db, me.uid)]);
    if (core.postOfWeek(posts, week)) throw new HttpError(409, "Você já enviou o print desta semana. Na próxima semana tem bônus de novo.");
    const sum = core.summarizeDay(records, day);
    if (sum.exercises < core.MIN_EXERCISES) throw new HttpError(400, `Faça pelo menos ${core.MIN_EXERCISES} exercícios no dia para ganhar o bônus.`);
    const bonus = core.bonusOf(sum);
    if (bonus.xp <= 0 && bonus.fr <= 0) throw new HttpError(400, "Esse dia ainda não tem XP para calcular o bônus.");
    const id = randomUUID();
    const u = me.user || {};
    const post = {
      id, uid: me.uid, name: u.fullName || u.userName || "", username: u.username || "",
      day, week, exercises: sum.exercises, baseXp: sum.xp, baseFr: sum.fr, bonusXp: bonus.xp, bonusFr: bonus.fr,
      image, status: "pending", at: now,
    };
    await db.collection(COL).doc(id).set(post);
    return { ok: true, post: publicPost(post) };
  },

  async adminList({ db, body }) {
    const status = ["pending", "approved", "rejected"].includes(body.status) ? body.status : "pending";
    const snap = await db.collection(COL).where("status", "==", status).get();
    const rows = snap.docs.map((d) => adminRow(d.data())).sort((a, b) => (status === "pending" ? a.at - b.at : (b.decidedAt || 0) - (a.decidedAt || 0))).slice(0, 60);
    return { posts: rows };
  },

  async adminImage({ db, body }) {
    const s = await db.collection(COL).doc(String(body.id || "")).get();
    if (!s.exists) throw new HttpError(404, "Envio não encontrado.");
    return { id: s.id, image: s.data().image };
  },

  async adminDecide({ db, me, body }) {
    const id = String(body.id || "");
    const approve = !!body.approve;
    const reason = String(body.reason || "").trim().slice(0, 200);
    const now = Date.now();
    const ref = db.collection(COL).doc(id);
    const out = await db.runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists) throw new HttpError(404, "Envio não encontrado.");
      const post = s.data();
      if (post.status !== "pending") throw new HttpError(409, "Este envio já foi avaliado.");
      if (approve) {
        const uRef = db.collection("users").doc(post.uid);
        const uSnap = await tx.get(uRef);
        if (!uSnap.exists) throw new HttpError(404, "Aluno não encontrado.");
        const user = uSnap.data();
        // Bônus fora do teto diário: soma direto no XP, nas moedas e no ranking.
        addXpFr(user, post.bonusXp, post.bonusFr, now);
        tx.set(uRef, user);
      }
      tx.update(ref, { status: approve ? "approved" : "rejected", decidedAt: now, decidedBy: me.uid, reason: approve ? "" : reason });
      return { post };
    });
    const { post } = out;
    if (approve) {
      // Histórico: é dele que sai o Hall da Fama (o XP precisa estar lá).
      await db.collection("history").doc(`bonus_${post.id}`).set({
        id: `bonus_${post.id}`, userId: post.uid, date: now, level: "-", theme: "Instagram",
        topic: `Bônus do story (${core.dateLabel(post.day)})`, score: post.exercises, total: post.exercises, type: "bonus",
        xpGained: post.bonusXp, frGained: post.bonusFr, signature: `bonus|${post.id}`,
      }).catch((e) => console.error("insta history:", e));
      await notify(db, post.uid, `Seu story do card de ${core.dateLabel(post.day)} foi aprovado! Você ganhou +${post.bonusXp} XP e +${fmtFr(post.bonusFr)}, 30% do que fez naquele dia. Obrigado por divulgar a Freedom.`).catch((e) => console.error("insta notify:", e));
    } else {
      // O motivo vem digitado pelo admin: fecha com ponto se ele não fechou.
      const motivo = reason ? `: ${reason}${/[.!?]$/.test(reason) ? "" : "."}` : ".";
      await notify(db, post.uid, `Não deu para aprovar o print do seu story do card de ${core.dateLabel(post.day)}${motivo} Você pode enviar outro print nesta semana.`).catch((e) => console.error("insta notify:", e));
    }
    return { ok: true, status: approve ? "approved" : "rejected" };
  },
};

exports.handler = async (event) => {
  const headers = buildHeaders(event.headers.origin || "");
  const reply = respond(headers);
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  if (event.httpMethod !== "POST") return reply(405, { error: "Método não permitido" });
  if (!hasFirebaseEnv()) return reply(500, { error: "Configuração de servidor incompleta." });

  let body;
  try { body = JSON.parse(event.body || "{}"); } catch { return reply(400, { error: "JSON inválido." }); }
  const action = String((body && body.action) || "");
  const fn = ACTIONS[action];
  if (!fn) return reply(400, { error: "Ação desconhecida." });

  const { db, auth } = initFirebase();
  try {
    const me = await requireUser(db, auth, event);
    if (action.startsWith("admin") && !isAdminDoc(me.user)) return reply(403, { error: "Apenas o administrador." });
    return reply(200, await fn({ db, me, body }));
  } catch (e) {
    if (e instanceof HttpError) return reply(e.status, { error: e.message });
    console.error(`insta-bonus.${action}:`, e);
    return reply(500, { error: "Erro no servidor. Tente novamente." });
  }
};
