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
const { resumoAquecimento, ehSemCredito } = require("./lib/vocab-warm");
const { MAX_PARALELO, metaRef, dispararGeracao, lerEstados, lerAquecimento, lancarProximas, reservarTema } = require("./lib/vocab-aquecer");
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

// Reserva o tema (transação com claim) e só então dispara a background.
// Sem reserva (outro pedido já reservou), não dispara nada.
const triggerGeneration = async (db, entry, opts = {}) => {
  const claim = await reservarTema(db, entry, opts);
  if (!claim) return false;
  await dispararGeracao(BASE_DO_PEDIDO || siteBaseUrl(), entry.id, !!opts.forcar, claim);
  return true;
};

// Falta de crédito no Google não é culpa do tema: a aula volta a ser
// tentada, mas no máximo uma vez a cada 10 min por tema (a tela do aluno
// pergunta a cada 4 s; sem essa espera, cada pergunta virava uma chamada).
const ESPERA_SEM_CREDITO_MS = 10 * 60 * 1000;
const MSG_SEM_CREDITO = "As aulas novas de vocabulário estão temporariamente indisponíveis. Tente de novo mais tarde, por favor.";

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
      // Geração perdida (mais de 10 min): reserva de novo e dispara.
      if (now - (d.updatedAt || d.createdAt || 0) > STALE_MS) await triggerGeneration(db, entry, { uid, now });
      return { status: "generating", id: entry.id };
    }
    if (ehSemCredito(d.lastError)) {
      if (now - (d.updatedAt || 0) < ESPERA_SEM_CREDITO_MS) return { status: "failed", id: entry.id, error: MSG_SEM_CREDITO };
      // Passou a espera: tenta de novo, com as tentativas devolvidas.
      const foi = await triggerGeneration(db, entry, { uid, now, zerarTentativas: true });
      return foi ? { status: "generating", id: entry.id } : { status: "failed", id: entry.id, error: MSG_SEM_CREDITO };
    }
    if ((d.attempts || 0) >= MAX_ATTEMPTS) {
      return { status: "failed", id: entry.id, error: "O Fred tentou algumas vezes e não conseguiu preparar esta aula. Avise o professor, por favor." };
    }
    await triggerGeneration(db, entry, { uid, now });
    return { status: "generating", id: entry.id };
  }

  // Primeira vez que alguém abre este tema.
  await triggerGeneration(db, entry, { uid, now });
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
    id: entry.id, level: entry.level, theme: entry.theme, attempts: 0, regeneratedAt: now,
    content: FieldValue.delete(),
  }, { merge: true });
  await triggerGeneration(db, entry, { uid: user?.uid || null, now, forcar: true, zerarTentativas: true });
  return { status: "generating", id: entry.id };
};

// ── Geração antecipada (painel admin) ──────────────────────────
// Ligar: grava fred_vocab_meta/aquecimento { ativo: true } e dispara as
// primeiras aulas; dali em diante cada aula que termina dispara a próxima
// (lib/vocab-aquecer.js), com a aba do painel aberta ou não.
const exigeAdmin = (user) => { if (!isAdminDoc(user)) throw new HttpError(403, "Só o administrador pode fazer isso."); };

const handleAdminStatus = async (db, user) => {
  exigeAdmin(user);
  const [docs, meta] = await Promise.all([lerEstados(db), lerAquecimento(db)]);
  return { ...resumoAquecimento(docs, Date.now()), ativo: !!meta.ativo, motivo: meta.motivo || null };
};

// Ao religar: temas que falharam por falta de crédito (não por culpa do tema)
// voltam a ter tentativas. Com repetirFalhas, todos os "falhou 3 vezes" voltam.
const devolverTentativas = async (db, docs, todas) => {
  const ids = Object.entries(docs)
    .filter(([, d]) => d && d.status === "error" && (todas || ehSemCredito(d.lastError)))
    .map(([id]) => id);
  for (let i = 0; i < ids.length; i += 400) {
    const lote = db.batch();
    ids.slice(i, i + 400).forEach((id) => lote.set(db.collection("fred_vocab").doc(id), { attempts: 0, lastError: null }, { merge: true }));
    await lote.commit();
  }
  return ids.length;
};

const handleAdminWarm = async (db, uid, user, body) => {
  exigeAdmin(user);
  const now = Date.now();
  if (body.ligar === false) {
    await metaRef(db).set({ ativo: false, pausadoEm: now }, { merge: true });
    return { ...resumoAquecimento(await lerEstados(db), now), ativo: false, motivo: null, disparadas: [] };
  }
  const max = Math.min(MAX_PARALELO, Math.max(1, parseInt(body.max, 10) || 4));
  await devolverTentativas(db, await lerEstados(db), body.repetirFalhas === true);
  await metaRef(db).set({ ativo: true, max, porUid: uid, iniciadoEm: now, motivo: null, disparos: 0, falhasSeguidas: 0 }, { merge: true });
  const { docs, disparar } = await lancarProximas(db, BASE_DO_PEDIDO || siteBaseUrl(), max, uid);
  return { ...resumoAquecimento(docs, now), ativo: true, motivo: null, disparadas: disparar };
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
