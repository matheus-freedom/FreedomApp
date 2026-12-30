// ============================================================
// FREEDOMAPP — Function: fred-explains
// ------------------------------------------------------------
// Porta de entrada do "Fred explica" (aulas de gramática na voz do
// Fred). É a function SÍNCRONA (26s): responde rápido e nunca chama
// a IA diretamente — quem gera é a fred-explains-background.
//
// Ações (campo "action" do body):
//   get        → devolve a aula pronta do banco (fred_lessons/{id}).
//                Se ainda não existe, cria o "pedido" e dispara a
//                geração em segundo plano; o front acompanha o doc
//                em tempo real (onSnapshot) e a aula aparece sozinha.
//   complete   → recebe as respostas do checkpoint final, corrige
//                NO SERVIDOR e dá o XP (uma vez por tema).
//   feedback   → 👍/👎 do aluno sobre a aula (qualidade).
//   regenerate → (admin) apaga e gera de novo uma aula ruim.
//
// Economia de créditos: cada tema é gerado UMA vez para a escola
// inteira. O primeiro aluno que pede espera ~1 minuto; todos os
// outros abrem na hora. O catálogo tem ~117 temas, então o gasto
// máximo desta funcionalidade é fixo e pequeno.
// ============================================================

const { siteBaseUrl, baseDoPedido } = require("./lib/site-url");
let BASE_DO_PEDIDO = null; // endereço deste pedido: o endereço de teste chama as próprias background functions (lib/site-url.js)
const { initializeApp, getApps, cert } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");
const { randomUUID } = require("crypto");
const { resolveLesson, scoreFinalQuiz, publicLesson, LESSON_XP } = require("./lib/fred-core");
const { signScoped } = require("./lib/journey-sign");
const { deepShuffleQuestions } = require("./lib/shuffle");

// Mesmo teto diário de XP do award-activity: a aula entra na conta.
// Teto diário geral (1.000 XP e FR$ 10, somando exercícios, aulas, Duelo e Games): lib/daily-cap.js
const { capDaily } = require("./lib/daily-cap");
// Quantas gerações fracassadas antes de desistir de um tema (e avisar
// o aluno para reportar). Evita looping de tentativas pagas.
const MAX_ATTEMPTS = 3;
// Um pedido "em geração" mais velho que isto é considerado travado
// (a background function morreu no meio) e pode ser disparado de novo.
const STALE_MS = 10 * 60 * 1000;

const ALLOWED_ORIGINS = [
  "https://freedom.app.br",
  "https://www.freedom.app.br",
  "http://localhost:3000",
  "http://localhost:5173",
];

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

const reply = (headers, statusCode, body) => ({ statusCode, headers, body: JSON.stringify(body) });

// ── Dispara a geração (assinada) ──────────────────────────────
// IMPORTANTE: o disparo é AGUARDADO (await). Numa function da Netlify
// (AWS Lambda por baixo), assim que o handler devolve a resposta o
// processo é congelado — um fetch "solto" (fire-and-forget) pode nem
// chegar a sair. Foi exatamente isso que travou a 1ª aula em produção:
// o doc ficava "generating" para sempre porque a background function
// nunca era chamada. Como uma background function responde 202 na
// hora (o trabalho continua depois), esperar custa ~100-300 ms.
const triggerGeneration = async (id, force = false) => {
  const base = BASE_DO_PEDIDO || siteBaseUrl();
  if (!base) { console.error("fred-explains: sem URL base para disparar a geração"); return false; }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(`${base}/.netlify/functions/fred-explains-background`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, force, signature: signScoped("fred-lesson", id) }),
      signal: ctrl.signal,
    });
    if (!res.ok && res.status !== 202) console.error("fred-explains: disparo respondeu", res.status, id);
    return true;
  } catch (e) {
    console.error("fred-explains: falha ao disparar a geração", id, String(e?.message || e));
    return false;
  } finally { clearTimeout(t); }
};

// ── Chaves de período (idênticas ao award-activity) ────────────
const { weekKeyOf, monthKeyOf } = require("./lib/ranking-core");
const getYearKey = (d = new Date()) => `${new Date(d.getTime() - 3 * 3600000).getUTCFullYear()}`;

// ── Ação: get ─────────────────────────────────────────────────
const handleGet = async (db, uid, entry, headers) => {
  const ref = db.collection("fred_lessons").doc(entry.id);
  const progRef = db.collection("fred_progress").doc(uid);
  const snap = await ref.get();
  const now = Date.now();

  // Marca "abriu" no progresso do aluno (para o catálogo mostrar
  // "em andamento"). Falha aqui não pode derrubar a aula.
  progRef.set({ lessons: { [entry.id]: { openedAt: now } } }, { merge: true }).catch(() => {});

  if (snap.exists) {
    const d = snap.data();
    if (d.status === "ready" && d.content) {
      // Aulas gravadas ANTES do embaralhamento têm a resposta certa
      // quase sempre na "letra A". Conserta uma única vez, aqui, e
      // regrava — o checkpoint é corrigido no servidor com o gabarito
      // do doc, então a ordem PRECISA ficar persistida (não dá para
      // embaralhar só na tela).
      let content = d.content;
      if (!d.shuffled) {
        content = deepShuffleQuestions(content);
        await ref.set({ content, shuffled: true, updatedAt: now }, { merge: true }).catch((e) => console.error("fred-explains: falha ao regravar embaralhado", entry.id, e));
      }
      const prog = (await progRef.get().catch(() => null))?.data()?.lessons?.[entry.id] || null;
      return reply(headers, 200, { status: "ready", id: entry.id, lesson: publicLesson(content), model: d.model || null, progress: prog });
    }
    if (d.status === "generating") {
      // Geração travada? Dispara de novo.
      if (now - (d.updatedAt || d.createdAt || 0) > STALE_MS) {
        await ref.set({ updatedAt: now }, { merge: true });
        await triggerGeneration(entry.id);
      }
      return reply(headers, 200, { status: "generating", id: entry.id });
    }
    // status === "error"
    if ((d.attempts || 0) >= MAX_ATTEMPTS) {
      return reply(headers, 200, { status: "failed", id: entry.id, error: "O Fred tentou algumas vezes e não conseguiu preparar esta aula. Avise o professor, por favor." });
    }
    await ref.set({ status: "generating", updatedAt: now }, { merge: true });
    await triggerGeneration(entry.id);
    return reply(headers, 200, { status: "generating", id: entry.id });
  }

  // Primeira vez que alguém pede este tema: registra o pedido. create()
  // falha se outro aluno pediu no mesmo instante — aí só acompanhamos.
  try {
    await ref.create({
      id: entry.id, level: entry.level, topic: entry.topic,
      status: "generating", attempts: 0, requestedBy: uid, createdAt: now, updatedAt: now,
    });
  } catch (e) {
    const isRace = e?.code === 6 || e?.code === "already-exists" || String(e?.message || "").includes("already exists");
    if (!isRace) throw e;
    return reply(headers, 200, { status: "generating", id: entry.id });
  }
  await triggerGeneration(entry.id);
  return reply(headers, 200, { status: "generating", id: entry.id });
};

// ── Ação: complete (checkpoint final → XP) ─────────────────────
const handleComplete = async (db, uid, entry, body, headers) => {
  const lessonSnap = await db.collection("fred_lessons").doc(entry.id).get();
  if (!lessonSnap.exists || lessonSnap.data().status !== "ready") {
    return reply(headers, 400, { error: "Esta aula ainda não está pronta." });
  }
  const result = scoreFinalQuiz(lessonSnap.data().content, body.answers);

  const progRef = db.collection("fred_progress").doc(uid);
  const userRef = db.collection("users").doc(uid);
  const now = Date.now();

  const out = await db.runTransaction(async (tx) => {
    const [progSnap, userSnap] = await Promise.all([tx.get(progRef), tx.get(userRef)]);
    if (!userSnap.exists) throw new Error("USER_NOT_FOUND");
    const prog = progSnap.exists ? progSnap.data() : { lessons: {} };
    const lessons = prog.lessons || {};
    const prev = lessons[entry.id] || {};
    const alreadyCompleted = !!prev.completedAt;

    const next = {
      ...prev,
      attempts: (prev.attempts || 0) + 1,
      bestPct: Math.max(prev.bestPct || 0, result.pct),
      lastPct: result.pct,
      lastAt: now,
    };
    if (result.passed && !alreadyCompleted) next.completedAt = now;

    let xpGained = 0, totalXp = null, dailyCapped = false;
    // XP só na PRIMEIRA aprovação — refazer serve para revisar, não
    // para acumular pontos com o mesmo tema.
    if (result.passed && !alreadyCompleted) {
      const user = userSnap.data();
      const g = user.gamification || {};
      const d = new Date();
      // A aula rende só XP (sem moedas); entra no mesmo teto do dia.
      const cap = capDaily(g, LESSON_XP, 0, d);
      xpGained = cap.xp;
      dailyCapped = cap.capped;

      const wk = weekKeyOf(now), mk = monthKeyOf(now), yk = getYearKey(d);
      if (g.lastWeekKey && g.lastWeekKey !== wk) { g.weeklyXp = 0; g.weeklyActivities = 0; }
      if (g.lastMonthKey && g.lastMonthKey !== mk) { g.monthlyXp = 0; g.monthlyActivities = 0; }
      if (g.lastYearKey && g.lastYearKey !== yk) { g.yearlyXp = 0; }

      g.xp = (g.xp || 0) + xpGained;
      g.weeklyXp = (g.weeklyXp || 0) + xpGained;
      g.monthlyXp = (g.monthlyXp || 0) + xpGained;
      g.yearlyXp = (g.yearlyXp || 0) + xpGained;
      g.lastWeekKey = wk; g.lastMonthKey = mk; g.lastYearKey = yk;
      user.gamification = g;
      tx.set(userRef, user);
      totalXp = g.xp;
      next.xpAwarded = xpGained;
    }

    lessons[entry.id] = next;
    tx.set(progRef, { lessons, updatedAt: now }, { merge: true });
    return { xpGained, totalXp, alreadyCompleted, progress: next, dailyCapped };
  });

  // Registro no histórico para o XP contar no ranking semanal/mensal
  // (a apuração do Hall da Fama lê a coleção history). Só quando houve
  // XP de verdade — repetições não entram.
  if (out.xpGained > 0) {
    const record = {
      id: randomUUID(), userId: uid, date: now,
      level: entry.level, theme: "Gramática", topic: `Fred explica: ${entry.topic}`,
      score: result.score, total: result.total, type: "lesson",
      xpGained: out.xpGained, frGained: 0, signature: `lesson|${entry.id}`,
    };
    await db.collection("history").doc(record.id).set(record).catch((e) => console.error("fred history:", e));
  }

  return reply(headers, 200, { ...result, ...out });
};

// ── Ação: feedback (👍/👎) ─────────────────────────────────────
const handleFeedback = async (db, uid, entry, body, headers) => {
  const vote = body.vote === "up" ? "up" : body.vote === "down" ? "down" : null;
  if (!vote) return reply(headers, 400, { error: "Voto inválido." });
  const ref = db.collection("fred_lessons").doc(entry.id);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new Error("NOT_FOUND");
    const fb = snap.data().feedback || { up: 0, down: 0, voters: {} };
    const previous = fb.voters?.[uid];
    if (previous === vote) return;
    if (previous) fb[previous] = Math.max(0, (fb[previous] || 0) - 1);
    fb[vote] = (fb[vote] || 0) + 1;
    fb.voters = { ...(fb.voters || {}), [uid]: vote };
    tx.set(ref, { feedback: fb }, { merge: true });
  });
  return reply(headers, 200, { ok: true, vote });
};

// ── Ação: regenerate (admin) ───────────────────────────────────
const handleRegenerate = async (db, uid, entry, headers) => {
  const userSnap = await db.collection("users").doc(uid).get();
  const u = userSnap.data() || {};
  if (!(u.isAdmin || String(u.username || "").toLowerCase() === "admin")) {
    return reply(headers, 403, { error: "Só o administrador pode regerar uma aula." });
  }
  const ref = db.collection("fred_lessons").doc(entry.id);
  const now = Date.now();
  await ref.set({
    id: entry.id, level: entry.level, topic: entry.topic,
    status: "generating", attempts: 0, updatedAt: now, regeneratedBy: uid, regeneratedAt: now,
    // Zera o feedback: a aula nova é outra aula.
    feedback: FieldValue.delete(),
  }, { merge: true });
  await db.collection("fred_meta").doc("index").set({ ready: { [entry.id]: FieldValue.delete() }, updatedAt: now }, { merge: true }).catch(() => {});
  await triggerGeneration(entry.id, true);
  return reply(headers, 200, { status: "generating", id: entry.id });
};

exports.handler = async (event) => {
  BASE_DO_PEDIDO = baseDoPedido(event);
  const headers = buildHeaders(event.headers.origin || "");
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  if (event.httpMethod !== "POST") return reply(headers, 405, { error: "Método não permitido" });
  if (!process.env.FIREBASE_PROJECT_ID) return reply(headers, 500, { error: "Configuração de servidor incompleta." });

  const { db, auth } = initFirebase();

  const token = (event.headers.authorization || event.headers.Authorization || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return reply(headers, 401, { error: "Não autenticado." });
  let uid;
  try { uid = (await auth.verifyIdToken(token)).uid; }
  catch { return reply(headers, 401, { error: "Sessão inválida. Faça login novamente." }); }

  let body;
  try { body = JSON.parse(event.body || "{}"); } catch { return reply(headers, 400, { error: "JSON inválido." }); }

  const entry = resolveLesson({ id: body.id, level: body.level, topic: body.topic });
  if (!entry) return reply(headers, 400, { error: "Tema não encontrado no catálogo." });

  try {
    // Conta "Não sou aluno" (só Christmas Challenge): o Fred explica é
    // exclusivo dos alunos — e gerar aula nova custa IA.
    const who = (await db.collection("users").doc(uid).get()).data() || {};
    if (who.accessType === "challenge_only" && !who.isAdmin) return reply(headers, 403, { error: "Exclusivo para alunos Freedom." });
    switch (body.action || "get") {
      case "get": return await handleGet(db, uid, entry, headers);
      case "complete": return await handleComplete(db, uid, entry, body, headers);
      case "feedback": return await handleFeedback(db, uid, entry, body, headers);
      case "regenerate": return await handleRegenerate(db, uid, entry, headers);
      default: return reply(headers, 400, { error: "Ação desconhecida." });
    }
  } catch (error) {
    console.error("fred-explains:", error);
    if (String(error?.message).includes("USER_NOT_FOUND")) return reply(headers, 404, { error: "Usuário não encontrado." });
    return reply(headers, 500, { error: "Não consegui falar com o Fred agora. Tente novamente." });
  }
};
