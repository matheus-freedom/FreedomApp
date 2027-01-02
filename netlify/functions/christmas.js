// ============================================================
// FREEDOMAPP — Function: christmas
// ------------------------------------------------------------
// Tudo do Christmas Challenge passa por aqui, no SERVIDOR:
//
//   Participante
//     status         → situação (corações, dias, stories) + inscrição
//     join           → entra no desafio (nível + vertente)
//     settings       → troca nível/vertente (vale para os próximos
//                      exercícios abertos)
//     exercise       → entrega um exercício do dia (banco; gera só se
//                      ninguém tiver gerado ainda)
//     submitStory    → envia o print do story (fica pendente)
//     activateGuest  → conta criada pelo botão "Não sou aluno":
//                      libera na hora, só com acesso ao desafio
//   Admin
//     adminOverview  → participantes + situação de cada um
//     adminStories / adminStoryImage / adminDecideStory
//     adminPending   → nº de stories esperando (aviso da tela inicial)
//     adminPregen    → manda gerar dias com antecedência
//
// Por que no servidor: o PRAZO é a regra central do desafio (vale
// prêmio em dinheiro). Se a hora da conclusão viesse do navegador,
// bastaria mudar o relógio do celular para "fazer ontem". Aqui a
// hora é sempre a do servidor.
// ============================================================

const { siteBaseUrl, baseDoPedido } = require("./lib/site-url");
let BASE_DO_PEDIDO = null; // endereço deste pedido: o endereço de teste chama as próprias background functions (lib/site-url.js)
const { initializeApp, getApps, cert } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");
const { randomUUID } = require("crypto");
const core = require("./lib/christmas-core");
const store = require("./lib/christmas-store");
const { signScoped } = require("./lib/journey-sign");

const ALLOWED_ORIGINS = ["https://freedom.app.br", "https://www.freedom.app.br", "http://localhost:3000", "http://localhost:5173"];
const buildHeaders = (origin) => ({
  "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
});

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

const isAdminDoc = (u) => !!u && (u.isAdmin === true || String(u.username || "").toLowerCase() === "admin");

// Imagem do story: JPEG comprimido no navegador (~100-250 KB). O
// teto protege o documento do Firestore (máx. 1 MB).
const MAX_IMAGE_CHARS = 900 * 1024;

const publicStory = (s) => ({ id: s.id, status: s.status, at: s.at, decidedAt: s.decidedAt || null, reason: s.reason || "" });

// Dispara a pré-geração em segundo plano (assinada: a URL da
// background function é pública).
const triggerPregen = async (days, allCombos) => {
  const base = BASE_DO_PEDIDO || siteBaseUrl();
  if (!base) return false;
  const ts = Date.now();
  const payload = JSON.stringify({ days, allCombos: !!allCombos, ts });
  try {
    await fetch(`${base}/.netlify/functions/christmas-pregen-background`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payload, signature: signScoped("xmas-pregen", payload) }),
    });
    return true;
  } catch (e) { console.error("christmas: falha ao disparar pré-geração", e); return false; }
};

exports._internals = { isAdminDoc, publicStory };

// E-mail do aluno: documento privado (contas novas e migradas) ou o
// público, enquanto a migração não roda.
const emailDe = async (db, uid, u) => {
  const p = await db.collection("users_private").doc(uid).get().catch(() => null);
  return (p && p.exists && p.data().email) || (u && u.email) || "";
};

exports.handler = async (event) => {
  BASE_DO_PEDIDO = baseDoPedido(event);
  const headers = buildHeaders(event.headers.origin || "");
  const reply = (statusCode, body) => ({ statusCode, headers, body: JSON.stringify(body) });
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  if (event.httpMethod !== "POST") return reply(405, { error: "Método não permitido" });
  if (!process.env.FIREBASE_PROJECT_ID) return reply(500, { error: "Configuração de servidor incompleta." });

  const { db, auth } = initFirebase();
  const token = (event.headers.authorization || event.headers.Authorization || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return reply(401, { error: "Não autenticado." });
  let uid;
  try { uid = (await auth.verifyIdToken(token)).uid; }
  catch { return reply(401, { error: "Sessão inválida. Faça login novamente." }); }

  let body;
  try { body = JSON.parse(event.body || "{}"); } catch { return reply(400, { error: "JSON inválido." }); }
  const action = String(body.action || "");
  const now = Date.now();

  try {
    const userRef = db.collection("users").doc(uid);
    const userSnap = await userRef.get();
    if (!userSnap.exists) return reply(404, { error: "Perfil não encontrado." });
    const user = userSnap.data();
    const admin = isAdminDoc(user);
    const pRef = store.participantRef(db, uid);

    // ── Conta "Não sou aluno" ─────────────────────────────────
    // Só contas recém-criadas (ainda sem decisão do admin) podem se
    // autoliberar — e só com acesso ao desafio. Conta recusada ou
    // bloqueada pelo admin continua como o admin deixou.
    if (action === "activateGuest") {
      // Depois do prazo final do desafio (fim do dia extra do dia 24),
      // ninguém novo entra pelo "Não sou aluno" — nem com o app antigo
      // aberto no celular. Quem já é aluno/aprovado segue normal abaixo.
      const st = user.accessStatus;
      if (["new", "pending"].includes(st) && now > core.graceEnd(core.TOTAL_DAYS)) {
        return reply(403, { error: "O Christmas Challenge já terminou. Para conhecer a Freedom, fale com a gente pelo WhatsApp." });
      }
      if (st === "approved" || st === undefined) return reply(200, { ok: true, accessStatus: "approved", accessType: user.accessType || "full" });
      if (!["new", "pending"].includes(st)) return reply(403, { error: "Esta conta precisa de liberação da Freedom. Fale com a secretaria." });
      const update = { accessStatus: "approved", accessType: "challenge_only", guestSignup: true, accessDecidedAt: now, accessDecidedBy: "christmas-signup" };
      await userRef.update(update);
      await db.collection("access_log").add({
        userId: uid, fullName: user.fullName || "", username: user.username || "", email: await emailDe(db, uid, user),
        decision: "approve", status: "approved", reason: "Christmas Challenge — cadastro 'Não sou aluno'", by: "sistema", byName: "Christmas Challenge", at: now,
      }).catch(() => {});
      return reply(200, { ok: true, accessStatus: "approved", accessType: "challenge_only" });
    }

    // Daqui para baixo, só quem tem acesso liberado.
    if (!admin && (user.accessStatus ?? "approved") !== "approved") return reply(403, { error: "Acesso não liberado." });

    if (action === "status") {
      const snap = await pRef.get();
      const p = snap.exists ? snap.data() : null;
      const stories = p ? (await db.collection("xmas_stories").where("uid", "==", uid).get()).docs.map(d => publicStory(d.data())).sort((a, b) => b.at - a.at) : [];
      return reply(200, {
        now, joined: !!p,
        settings: p ? { level: p.level, theme: p.theme } : null,
        status: core.computeStatus(p || {}, now),
        stories,
        isAdmin: admin,
      });
    }

    if (action === "join" || action === "settings") {
      const level = String(body.level || ""), theme = String(body.theme || "");
      if (!core.isValidLevel(level) || !core.isValidTheme(theme)) return reply(400, { error: "Escolha um nível e uma vertente." });
      if (now >= core.graceEnd(core.TOTAL_DAYS)) return reply(400, { error: "O Christmas Challenge 2026 já terminou." });
      if (action === "join") {
        const email = await emailDe(db, uid, user);
        await db.runTransaction(async (tx) => {
          const s = await tx.get(pRef);
          if (s.exists) { tx.update(pRef, { level, theme, updatedAt: now }); return; }
          tx.set(pRef, {
            uid, level, theme, joinedAt: now, updatedAt: now,
            name: user.userName || "", fullName: user.fullName || "", username: user.username || "", email,
            isGuest: user.accessType === "challenge_only",
            days: {}, storiesApproved: 0, storiesPending: 0,
          });
        });
      } else {
        const s = await pRef.get();
        if (!s.exists) return reply(400, { error: "Você ainda não entrou no desafio." });
        await pRef.update({ level, theme, updatedAt: now });
      }
      const fresh = (await pRef.get()).data();
      return reply(200, { ok: true, settings: { level, theme }, status: core.computeStatus(fresh, now) });
    }

    if (action === "exercise") {
      const day = Number(body.day), slot = Number(body.slot);
      if (!core.isValidDay(day) || !core.isValidSlot(slot)) return reply(400, { error: "Exercício inválido." });
      const snap = await pRef.get();
      const p = snap.exists ? snap.data() : null;
      // Admin pode abrir qualquer dia para conferir o conteúdo (não
      // conta como participação). Os demais, só hoje ou o dia nas +24h.
      const preview = admin && !!body.preview;
      if (!preview) {
        if (!p) return reply(400, { error: "Entre no desafio primeiro." });
        if (!core.canOpenDay(p, day, now)) {
          return reply(403, { error: now < core.dayStart(day) ? "Este dia ainda não foi liberado. Os exercícios abrem à meia-noite (horário de Brasília)." : "O prazo deste dia já terminou." });
        }
      }
      const level = preview && core.isValidLevel(body.level) ? body.level : p?.level;
      const theme = preview && core.isValidTheme(body.theme) ? body.theme : p?.theme;
      if (!core.isValidLevel(level) || !core.isValidTheme(theme)) return reply(400, { error: "Escolha nível e vertente." });
      const spec = core.exerciseSpec(day, slot, level, theme);
      const { content, cached } = await store.getOrGenerate(db, spec, { deadlineMs: Date.now() + 9000 });
      if (!preview) {
        // Marca que ESTE aluno abriu este exercício: o award-activity só
        // aceita a conclusão de exercício que foi entregue por aqui.
        const key = `days.${day}.opened.${slot}`;
        if (core.canPlayDay(p, day, now) && !p.days?.[String(day)]?.opened?.[String(slot)]) await pRef.update({ [key]: { at: now, level, theme }, updatedAt: now });
      }
      return reply(200, {
        cached, content,
        meta: { id: spec.id, day, slot, kind: spec.kind, level, theme, topic: core.topicLabelOf(spec), preview },
      });
    }

    if (action === "submitStory") {
      const image = String(body.image || "");
      if (!/^data:image\/(jpeg|png|webp);base64,/.test(image)) return reply(400, { error: "Envie uma imagem (print do story)." });
      if (image.length > MAX_IMAGE_CHARS) return reply(400, { error: "Imagem grande demais. Tente outro print." });
      const id = randomUUID();
      const result = await db.runTransaction(async (tx) => {
        const s = await tx.get(pRef);
        if (!s.exists) return { error: "Entre no desafio primeiro." };
        const p = s.data();
        const used = (p.storiesApproved || 0) + (p.storiesPending || 0);
        if (used >= core.MAX_STORIES) return { error: `Você já enviou ${core.MAX_STORIES} stories (o máximo). Se algum for recusado, a vaga volta.` };
        tx.set(db.collection("xmas_stories").doc(id), {
          id, uid, name: p.fullName || p.name || "", username: p.username || "", isGuest: !!p.isGuest,
          image, status: "pending", at: now,
        });
        tx.update(pRef, { storiesPending: (p.storiesPending || 0) + 1, updatedAt: now });
        return { ok: true };
      });
      if (result.error) return reply(400, { error: result.error });
      return reply(200, { ok: true, story: { id, status: "pending", at: now } });
    }

    // ═════════════════════ Admin ═════════════════════
    if (!action.startsWith("admin")) return reply(400, { error: "Ação desconhecida." });
    if (!admin) return reply(403, { error: "Apenas o administrador." });

    if (action === "adminPending") {
      const agg = await db.collection("xmas_stories").where("status", "==", "pending").count().get();
      return reply(200, { pending: agg.data().count });
    }

    if (action === "adminOverview") {
      const snap = await db.collection("xmas_participants").get();
      const participants = snap.docs.map(d => {
        const p = d.data();
        const st = core.computeStatus(p, now);
        return {
          uid: p.uid, name: p.fullName || p.name || "", username: p.username || "", email: p.email || "", isGuest: !!p.isGuest,
          level: p.level, theme: p.theme, joinedAt: p.joinedAt,
          daysDone: st.daysDone, hearts: st.hearts, misses: st.misses, eliminated: st.eliminated,
          storiesApproved: st.stories, storiesPending: p.storiesPending || 0, entries: st.entries,
          todayDone: st.today >= 1 && st.today <= core.TOTAL_DAYS ? st.days[st.today - 1].done : 0,
        };
      });
      const bank = await db.collection("xmas_bank").select("day").get();
      const perDay = {};
      bank.docs.forEach(d => { const k = d.get("day"); perDay[k] = (perDay[k] || 0) + 1; });
      return reply(200, { now, today: core.dayNumberAt(now), participants, bankPerDay: perDay, perDayTotal: core.LEVELS.length * core.THEME_IDS.length * core.SLOTS_PER_DAY });
    }

    if (action === "adminStories") {
      const status = ["pending", "approved", "rejected"].includes(body.status) ? body.status : "pending";
      const snap = await db.collection("xmas_stories").where("status", "==", status).get();
      const list = snap.docs.map(d => { const s = d.data(); return { id: s.id, uid: s.uid, name: s.name, username: s.username, isGuest: !!s.isGuest, status: s.status, at: s.at, decidedAt: s.decidedAt || null, reason: s.reason || "" }; })
        .sort((a, b) => status === "pending" ? a.at - b.at : b.at - a.at).slice(0, 200);
      return reply(200, { stories: list });
    }

    if (action === "adminStoryImage") {
      const s = await db.collection("xmas_stories").doc(String(body.id || "")).get();
      if (!s.exists) return reply(404, { error: "Story não encontrado." });
      return reply(200, { id: s.id, image: s.data().image });
    }

    if (action === "adminDecideStory") {
      const id = String(body.id || ""), approve = !!body.approve, reason = String(body.reason || "").slice(0, 200);
      const sRef = db.collection("xmas_stories").doc(id);
      const result = await db.runTransaction(async (tx) => {
        const s = await tx.get(sRef);
        if (!s.exists) return { error: "Story não encontrado." };
        const story = s.data();
        if (story.status !== "pending") return { error: "Este story já foi avaliado." };
        const ppRef = store.participantRef(db, story.uid);
        const pp = await tx.get(ppRef);
        const p = pp.exists ? pp.data() : {};
        const canApprove = (p.storiesApproved || 0) < core.MAX_STORIES;
        const finalApprove = approve && canApprove;
        tx.update(sRef, { status: finalApprove ? "approved" : "rejected", decidedAt: now, decidedBy: uid, reason: finalApprove ? "" : (reason || (approve ? "Limite de 5 stories já atingido." : "")) });
        if (pp.exists) {
          tx.update(ppRef, {
            storiesPending: Math.max(0, (p.storiesPending || 0) - 1),
            storiesApproved: (p.storiesApproved || 0) + (finalApprove ? 1 : 0),
            updatedAt: now,
          });
        }
        return { ok: true, status: finalApprove ? "approved" : "rejected" };
      });
      if (result.error) return reply(400, { error: result.error });
      return reply(200, result);
    }

    if (action === "adminPregen") {
      const days = (Array.isArray(body.days) ? body.days : [1, 2, 3]).map(Number).filter(core.isValidDay).slice(0, 6);
      const ok = await triggerPregen(days, body.allCombos !== false);
      return reply(200, { ok, days });
    }

    return reply(400, { error: "Ação desconhecida." });
  } catch (error) {
    console.error("christmas:", action, error);
    const msg = String(error?.message || "");
    if (msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) return reply(429, { error: "Muita gente ao mesmo tempo. Tente de novo em alguns segundos." });
    return reply(500, { error: action === "exercise" ? "Não consegui preparar este exercício agora. Tente novamente em instantes." : "Erro no servidor. Tente novamente." });
  }
};
