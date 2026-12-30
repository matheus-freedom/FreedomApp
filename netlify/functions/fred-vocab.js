// ============================================================
// FREEDOMAPP — Function: fred-vocab
// ------------------------------------------------------------
// Porta de entrada do "Fred explica: vocabulário". Como a fred-explains
// (gramática): responde rápido e nunca chama a IA; quem gera é a
// fred-vocab-background. O app pergunta de novo a cada poucos segundos
// enquanto a aula está "generating" (fred_vocab é fechada para o app
// nas regras do banco, então não há escuta em tempo real).
//
// Ações (campo "action"):
//   get       → a aula pronta (fred_vocab/{id}); se ainda não existe,
//               registra o pedido e dispara a geração.
//   complete  → corrige o quiz final NO SERVIDOR e dá +40 XP na primeira
//               aprovação (60%), dentro do teto diário.
//   regenerate→ (admin) descarta a aula e gera outra.
//   adminStatus → (admin) quantas aulas estão prontas, gerando, com erro
//               e faltando (painel, aba Vocabulário).
//   adminWarm → (admin) dispara a geração dos próximos temas que faltam,
//               sem passar de `max` ao mesmo tempo. O painel chama de
//               novo a cada poucos segundos enquanto a aba está aberta.
// O progresso fica no mesmo fred_progress/{uid}, com a chave V_...
// ============================================================

const { siteBaseUrl, baseDoPedido } = require("./lib/site-url");
const { randomUUID } = require("crypto");
const { hasFirebaseEnv, initFirebase, buildHeaders, respond, HttpError, requireUser, isAdminDoc, FieldValue } = require("./lib/server-base");
const { resolveVocab, scoreVocabQuiz, VOCAB_XP } = require("./lib/vocab-core");
const { signScoped } = require("./lib/journey-sign");
const { resumoAquecimento, planoAquecimento } = require("./lib/vocab-warm");
const { capDaily } = require("./lib/daily-cap");
const { addXpFr } = require("./lib/economy");

const MAX_ATTEMPTS = 3;
const STALE_MS = 10 * 60 * 1000;

// O disparo é aguardado: numa Lambda, um fetch solto pode nem sair
// (ver a fred-explains). A background responde 202 na hora.
// Endereço deste pedido (o endereço de teste dispara a sua própria
// background function, não a da produção). Cada execução da function
// atende um pedido por vez, então guardar aqui é seguro.
let BASE_DO_PEDIDO = null;

const triggerGeneration = async (id, force = false) => {
  const base = BASE_DO_PEDIDO || siteBaseUrl();
  if (!base) { console.error("fred-vocab: sem URL base para disparar a geração"); return false; }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(`${base}/.netlify/functions/fred-vocab-background`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, force, signature: signScoped("fred-vocab", id) }),
      signal: ctrl.signal,
    });
    if (!res.ok && res.status !== 202) console.error("fred-vocab: disparo respondeu", res.status, id);
    return true;
  } catch (e) {
    console.error("fred-vocab: falha ao disparar a geração", id, String(e?.message || e));
    return false;
  } finally { clearTimeout(t); }
};

const handleGet = async (db, uid, entry) => {
  const ref = db.collection("fred_vocab").doc(entry.id);
  const progRef = db.collection("fred_progress").doc(uid);
  const now = Date.now();
  progRef.set({ lessons: { [entry.id]: { openedAt: now } } }, { merge: true }).catch(() => {});
  const snap = await ref.get();

  if (snap.exists) {
    const d = snap.data();
    if (d.status === "ready" && d.content) {
      const prog = (await progRef.get().catch(() => null))?.data()?.lessons?.[entry.id] || null;
      return { status: "ready", id: entry.id, lesson: d.content, progress: prog };
    }
    if (d.status === "generating") {
      if (now - (d.updatedAt || d.createdAt || 0) > STALE_MS) {
        await ref.set({ updatedAt: now }, { merge: true });
        await triggerGeneration(entry.id);
      }
      return { status: "generating", id: entry.id };
    }
    if ((d.attempts || 0) >= MAX_ATTEMPTS) {
      return { status: "failed", id: entry.id, error: "O Fred tentou algumas vezes e não conseguiu preparar esta aula. Avise o professor, por favor." };
    }
    await ref.set({ status: "generating", updatedAt: now }, { merge: true });
    await triggerGeneration(entry.id);
    return { status: "generating", id: entry.id };
  }

  try {
    await ref.create({ id: entry.id, level: entry.level, theme: entry.theme, status: "generating", attempts: 0, requestedBy: uid, createdAt: now, updatedAt: now });
  } catch (e) {
    const corrida = e?.code === 6 || e?.code === "already-exists" || String(e?.message || "").includes("already exists");
    if (!corrida) throw e;
    return { status: "generating", id: entry.id };
  }
  await triggerGeneration(entry.id);
  return { status: "generating", id: entry.id };
};

const handleComplete = async (db, uid, entry, body) => {
  const lessonSnap = await db.collection("fred_vocab").doc(entry.id).get();
  if (!lessonSnap.exists || lessonSnap.data().status !== "ready") throw new HttpError(400, "Esta aula ainda não está pronta.");
  const result = scoreVocabQuiz(lessonSnap.data().content, body.answers);
  const progRef = db.collection("fred_progress").doc(uid);
  const userRef = db.collection("users").doc(uid);
  const now = Date.now();

  const out = await db.runTransaction(async (tx) => {
    const [progSnap, userSnap] = await Promise.all([tx.get(progRef), tx.get(userRef)]);
    if (!userSnap.exists) throw new HttpError(404, "Usuário não encontrado.");
    const lessons = (progSnap.exists ? progSnap.data().lessons : null) || {};
    const prev = lessons[entry.id] || {};
    const alreadyCompleted = !!prev.completedAt;
    const next = { ...prev, attempts: (prev.attempts || 0) + 1, bestPct: Math.max(prev.bestPct || 0, result.pct), lastPct: result.pct, lastAt: now };
    if (result.passed && !alreadyCompleted) next.completedAt = now;

    let xpGained = 0, totalXp = null, dailyCapped = false;
    // XP só na primeira aprovação: refazer é para revisar.
    if (result.passed && !alreadyCompleted) {
      const user = userSnap.data();
      const g = user.gamification || (user.gamification = {});
      const cap = capDaily(g, VOCAB_XP, 0, new Date(now));
      xpGained = cap.xp;
      dailyCapped = cap.capped;
      addXpFr(user, xpGained, 0, now);
      tx.set(userRef, user);
      totalXp = user.gamification.xp;
      next.xpAwarded = xpGained;
    }
    tx.set(progRef, { lessons: { [entry.id]: next }, updatedAt: now }, { merge: true });
    return { xpGained, totalXp, alreadyCompleted, progress: next, dailyCapped };
  });

  // Histórico: o XP conta no ranking semanal e mensal (Hall da Fama).
  if (out.xpGained > 0) {
    const record = {
      id: randomUUID(), userId: uid, date: now,
      level: entry.level, theme: "Vocabulário", topic: `Fred explica: ${entry.theme}`,
      score: result.score, total: result.total, type: "lesson",
      xpGained: out.xpGained, frGained: 0, signature: `vocab|${entry.id}`,
    };
    await db.collection("history").doc(record.id).set(record).catch((e) => console.error("fred-vocab history:", e));
  }
  return { ...result, ...out };
};

const handleRegenerate = async (db, user, entry) => {
  if (!isAdminDoc(user)) throw new HttpError(403, "Só o administrador pode regerar uma aula.");
  const now = Date.now();
  await db.collection("fred_vocab").doc(entry.id).set({
    id: entry.id, level: entry.level, theme: entry.theme, status: "generating", attempts: 0, updatedAt: now, regeneratedAt: now,
    content: FieldValue.delete(),
  }, { merge: true });
  await triggerGeneration(entry.id, true);
  return { status: "generating", id: entry.id };
};

// ── Geração antecipada (painel admin) ──────────────────────────
// Lê só os campos de controle de fred_vocab (sem o conteúdo da aula).
const lerEstados = async (db) => {
  const snap = await db.collection("fred_vocab").select("status", "attempts", "updatedAt", "createdAt", "lastError", "model", "usage").get();
  const docs = {};
  snap.docs.forEach((d) => { docs[d.id] = d.data(); });
  return docs;
};

const exigeAdmin = (user) => { if (!isAdminDoc(user)) throw new HttpError(403, "Só o administrador pode fazer isso."); };

const handleAdminStatus = async (db, user) => {
  exigeAdmin(user);
  return resumoAquecimento(await lerEstados(db), Date.now());
};

const MAX_PARALELO = 8;
const handleAdminWarm = async (db, uid, user, body) => {
  exigeAdmin(user);
  const max = Math.min(MAX_PARALELO, Math.max(1, parseInt(body.max, 10) || 4));
  const now = Date.now();
  const docs = await lerEstados(db);
  const alvo = planoAquecimento(docs, now, max);
  const disparar = [];
  for (const e of alvo) {
    const ref = db.collection("fred_vocab").doc(e.id);
    if (!docs[e.id]) {
      try {
        await ref.create({ id: e.id, level: e.level, theme: e.theme, status: "generating", attempts: 0, requestedBy: uid, prewarm: true, createdAt: now, updatedAt: now });
      } catch (err) {
        // Um aluno abriu o tema neste instante: a geração dele já foi disparada.
        const corrida = err?.code === 6 || err?.code === "already-exists" || String(err?.message || "").includes("already exists");
        if (!corrida) throw err;
        continue;
      }
    } else {
      await ref.set({ status: "generating", updatedAt: now }, { merge: true });
    }
    docs[e.id] = { ...(docs[e.id] || {}), status: "generating", updatedAt: now };
    disparar.push(e.id);
  }
  await Promise.all(disparar.map((id) => triggerGeneration(id)));
  return { ...resumoAquecimento(docs, now), disparadas: disparar };
};

exports.handler = async (event) => {
  BASE_DO_PEDIDO = baseDoPedido(event);
  const headers = buildHeaders(event.headers.origin);
  const reply = respond(headers);
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  if (event.httpMethod !== "POST") return reply(405, { error: "Método não permitido." });
  if (!hasFirebaseEnv()) return reply(500, { error: "Configuração de servidor incompleta." });
  try {
    const { db, auth } = initFirebase();
    const { uid, user } = await requireUser(db, auth, event);
    let body;
    try { body = JSON.parse(event.body || "{}") || {}; } catch { return reply(400, { error: "Pedido inválido." }); }
    // Visitante (só desafios): o Fred explica é dos alunos, e gerar aula custa IA.
    if (user.accessType === "challenge_only" && !isAdminDoc(user)) return reply(403, { error: "Exclusivo para alunos Freedom." });
    if (body.action === "adminStatus") return reply(200, await handleAdminStatus(db, user));
    if (body.action === "adminWarm") return reply(200, await handleAdminWarm(db, uid, user, body));
    const entry = resolveVocab({ id: body.id });
    if (!entry) return reply(400, { error: "Tema não encontrado." });
    switch (body.action || "get") {
      case "get": return reply(200, await handleGet(db, uid, entry));
      case "complete": return reply(200, await handleComplete(db, uid, entry, body));
      case "regenerate": return reply(200, await handleRegenerate(db, user, entry));
      default: return reply(400, { error: "Ação desconhecida." });
    }
  } catch (e) {
    if (e instanceof HttpError) return reply(e.status, { error: e.message });
    console.error("[fred-vocab]", e);
    return reply(500, { error: "Não consegui falar com o Fred agora. Tente novamente." });
  }
};
