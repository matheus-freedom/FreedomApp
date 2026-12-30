// ============================================================
// FREEDOMAPP — Function: award-activity
// ------------------------------------------------------------
// Concede XP/Freedom Coins de uma atividade concluída, do lado
// do SERVIDOR, para que o aluno não possa forjar pontos.
//
// Regras de negócio (todas aplicadas AQUI, nunca confiando no
// cliente):
//   1) A identidade do aluno vem do token de login (Firebase ID
//      token), não de um campo enviado pelo navegador.
//   2) O XP é calculado a partir da nota (acerto %), no máximo
//      100 por atividade.
//   3) "Só na primeira vez": se o aluno JÁ tem essa atividade no
//      histórico (mesma assinatura tipo|nível|tema|tópico), a
//      repetição — pelo botão "Refazer" ou pela aba Histórico —
//      concede 0 XP e 0 moedas.
//   4) Teto diário geral de 1.000 XP e FR$ 10 (lib/daily-cap.js).
//
// Também grava o registro no histórico (fonte confiável) e
// atualiza desafios ativos. Na virada de semana/mês salva o
// snapshot do ranking com trava "criar-se-não-existir" (corrige
// o bug de sobrescrita/notificação duplicada — B7).
//
// Molde de Admin SDK/env herdado de placement-background.js.
// ============================================================

const { siteBaseUrl, baseDoPedido } = require("./lib/site-url");
let BASE_DO_PEDIDO = null; // endereço deste pedido: o endereço de teste chama as próprias background functions (lib/site-url.js)
const { initializeApp, getApps, cert } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");
const { randomUUID } = require("crypto");
const { weekKeyOf, monthKeyOf, SOURCE_TAG } = require("./lib/ranking-core");
const { resolvePosition, canAccess } = require("./lib/journey-core");
const xmasCore = require("./lib/christmas-core");
const { signScoped } = require("./lib/journey-sign");
const { recordCompletion: recordChristmas } = require("./lib/christmas-store");

// Teto diário geral (1.000 XP e FR$ 10, somando exercícios, aulas, Duelo e Games): lib/daily-cap.js
const { capDaily } = require("./lib/daily-cap");

const ALLOWED_ORIGINS = [
  "https://freedom.app.br",
  "https://www.freedom.app.br",
  "http://localhost:3000",
  "http://localhost:5173",
];

const buildHeaders = (origin) => {
  const allowedOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
  };
};

// ── Firebase Admin (mesmo molde/env do placement-background) ──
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

// ── Helpers de período ────────────────────────────────────────
// Vêm de lib/ranking-core.js e são calculados no horário de
// Brasília, igual ao que o navegador do aluno faz. Antes rodavam em
// UTC: nos domingos, das 21h à meia-noite, o servidor já achava que
// era segunda e zerava o XP semanal do aluno antes da hora.
const getWeekKey = (date = new Date()) => weekKeyOf(date.getTime());
const getMonthKey = (date = new Date()) => monthKeyOf(date.getTime());
const getYearKey = (date = new Date()) => `${new Date(date.getTime() - 3 * 3600000).getUTCFullYear()}`;

// A apuração do Top 3 (Hall da Fama) NÃO acontece mais aqui.
// Ela saía dos contadores weeklyXp/monthlyXp, que esta mesma
// transação acabara de zerar — o campeão sumia do próprio pódio, e
// quando a foto saía dias depois ela misturava semanas diferentes.
// Agora quem apura é ranking-snapshot-background.js, somando a
// coleção `history`. Aqui só avisamos que há período a fechar.
const DIA_MS = 86400000;
let jaConferiuPendencia = false;

const urlDaApuracao = () => {
  const base = BASE_DO_PEDIDO || siteBaseUrl();
  return base ? `${base}/.netlify/functions/ranking-snapshot-background` : null;
};

const dispararApuracao = async (windowDays) => {
  const url = urlDaApuracao();
  if (!url) return;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 2500);
  try {
    // Background function: responde 202 na hora, não segura o aluno.
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ windowDays, ts: Date.now(), signature: signScoped("ranking", `${windowDays}:${Math.floor(Date.now() / 60000)}`) }),
      signal: ctrl.signal,
    });
  } catch { /* melhor esforço — a rotina diária cobre de qualquer jeito */ }
  finally { clearTimeout(t); }
};

// Falta fechar a última semana encerrada? (1 leitura barata, e só
// na primeira atividade de cada instância da função)
const faltaFecharSemana = async (db) => {
  if (jaConferiuPendencia) return false;
  jaConferiuPendencia = true;
  try {
    const chave = weekKeyOf(Date.now() - 7 * DIA_MS);
    const snap = await db.collection("ranking_snapshots").doc(`weekly_${chave}`).get();
    return !snap.exists || (snap.data() || {}).source !== SOURCE_TAG;
  } catch {
    return false;
  }
};

// ── Assinatura de uma atividade (identidade para o "1ª vez") ──
// Para exercícios da Journey a assinatura vem da POSIÇÃO na trilha,
// não do texto do tópico. Duas razões: (a) renomear um tópico do
// currículo não faz o aluno ganhar XP de novo pelo mesmo exercício;
// (b) a mesma gramática praticada na trilha e na prática livre são
// atividades diferentes e cada uma dá XP na sua primeira vez.
const normalizeTopic = (t) => String(t || "").toLowerCase().trim();
const signatureOf = (a) =>
  a.christmas
    ? `xmas|d${a.christmas.day}|s${a.christmas.slot}`
    : a.journey
    ? `journey|${a.journey.journeyId}|s${a.journey.season}|n${a.journey.node}|${a.journey.kind}`
    : `${a.type}|${a.level}|${a.theme}|${normalizeTopic(a.topic)}`;

// Christmas Challenge: só (dia, posição) válidos. O prazo e a
// inscrição são conferidos depois, em recordChristmas.
const parseChristmas = (raw) => {
  if (!raw || typeof raw !== "object") return null;
  const day = Number(raw.day), slot = Number(raw.slot);
  if (!xmasCore.isValidDay(day) || !xmasCore.isValidSlot(slot)) return null;
  return { day, slot };
};

// ── Journey: validação da posição e gravação do progresso ─────
// resolvePosition confere contra o currículo de verdade (o mesmo
// JSON que o front usa): a Season existe, o nó existe dentro dela e
// aquele TIPO de exercício existe naquele nó — um Review, por
// exemplo, só tem gramática. Qualquer coisa fora disso vira "sem
// jornada": a atividade ainda conta como prática livre, mas não
// suja o progresso da trilha.
const parseJourney = (raw) => {
  const pos = resolvePosition(raw);
  if (!pos) return null;
  return { journeyId: pos.journeyId, season: pos.season, node: pos.node, kind: pos.kind };
};

const starsFor = (pct) => (pct >= 90 ? 3 : pct >= 75 ? 2 : 1);

// Grava o resultado do exercício em journey_progress/{uid}.
// Guarda a MELHOR nota (o aluno pode refazer para subir de estrelas)
// e o número de tentativas. Transação porque dois exercícios podem
// terminar quase juntos (ex.: aluno com duas abas abertas).
const saveJourneyProgress = async (db, uid, journey, pct) => {
  const ref = db.collection("journey_progress").doc(uid);
  const userRef = db.collection("users").doc(uid);
  const nodeKey = `s${journey.season}_n${journey.node}`;
  return db.runTransaction(async (tx) => {
    // Leituras primeiro (exigência do Firestore em transações).
    const [snap, userSnap] = await Promise.all([tx.get(ref), tx.get(userRef)]);
    const data = snap.exists ? snap.data() : { journeys: {} };

    // O aluno realmente podia estar neste Step? Sem esta conferência,
    // um POST forjado marcaria a trilha inteira como concluída — e a
    // sequência dos Steps, que é a espinha da Journey, viraria enfeite.
    const pos = resolvePosition(journey);
    const access = pos ? canAccess(pos, snap.exists ? snap.data() : null, (userSnap.data() || {}).gamification) : { allowed: false };
    if (!access.allowed) {
      console.warn("journey progress recusado (posição bloqueada):", uid, nodeKey);
      return false;
    }

    if (!data.journeys) data.journeys = {};
    if (!data.journeys[journey.journeyId]) data.journeys[journey.journeyId] = { startedAt: Date.now(), nodes: {} };
    const j = data.journeys[journey.journeyId];
    if (!j.nodes) j.nodes = {};
    if (!j.nodes[nodeKey]) j.nodes[nodeKey] = { exercises: {} };
    const ex = j.nodes[nodeKey].exercises || (j.nodes[nodeKey].exercises = {});
    const prev = ex[journey.kind];
    const best = Math.max(pct, prev?.bestPct || 0);
    ex[journey.kind] = {
      bestPct: best,
      attempts: (prev?.attempts || 0) + 1,
      stars: starsFor(best),
      completedAt: prev?.completedAt || Date.now(),
      lastAt: Date.now(),
    };
    data.activeJourney = journey.journeyId;
    data.updatedAt = Date.now();
    tx.set(ref, data);
    return true;
  });
};

// ── Atualiza desafios ativos do aluno com o XP concedido ──────
const updateChallenges = async (db, uid, awardedXp) => {
  if (awardedXp <= 0) return; // repetição não move desafio
  const snap = await db.collection("challenges").get();
  const now = Date.now();
  for (const d of snap.docs) {
    const c = d.data();
    if (c.status !== "active" || !(c.participantIds || []).includes(uid)) continue;
    if (now > c.endDate) {
      c.status = "closed";
      const participants = (c.participantIds || [])
        .map((pid) => ({ id: pid, xp: (c.participantStats?.[pid]?.xpGained) || 0 }))
        .sort((a, b) => b.xp - a.xp);
      c.winnerId = participants[0]?.id;
    } else {
      if (!c.participantStats) c.participantStats = {};
      if (!c.participantStats[uid]) c.participantStats[uid] = { xpGained: 0, activitiesDone: 0 };
      c.participantStats[uid].xpGained += awardedXp;
      c.participantStats[uid].activitiesDone += 1;
    }
    await db.collection("challenges").doc(c.id).set(c);
  }
};

// Exposto só para os testes. A Netlify chama apenas exports.handler.
exports._internals = { parseJourney, parseChristmas, signatureOf, starsFor, normalizeTopic };

exports.handler = async (event) => {
  BASE_DO_PEDIDO = baseDoPedido(event);
  const origin = event.headers.origin || "";
  const headers = buildHeaders(origin);

  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  if (event.httpMethod !== "POST") return { statusCode: 405, headers, body: JSON.stringify({ error: "Método não permitido" }) };

  if (!process.env.FIREBASE_PROJECT_ID || !process.env.FIREBASE_CLIENT_EMAIL || !process.env.FIREBASE_PRIVATE_KEY) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: "Configuração de servidor incompleta." }) };
  }

  const { db, auth } = initFirebase();

  // ── 1) Identidade confiável a partir do token ──────────────
  const authHeader = event.headers.authorization || event.headers.Authorization || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) return { statusCode: 401, headers, body: JSON.stringify({ error: "Não autenticado." }) };
  let uid;
  try {
    const decoded = await auth.verifyIdToken(token);
    uid = decoded.uid;
  } catch {
    return { statusCode: 401, headers, body: JSON.stringify({ error: "Sessão inválida. Faça login novamente." }) };
  }

  // ── 2) Entrada da atividade ─────────────────────────────────
  let body;
  try { body = JSON.parse(event.body); } catch { return { statusCode: 400, headers, body: JSON.stringify({ error: "JSON inválido." }) }; }
  const { level, theme, topic, type, score, total } = body || {};
  if (!["quiz", "writing"].includes(type)) return { statusCode: 400, headers, body: JSON.stringify({ error: "Tipo de atividade inválido." }) };
  const s = Number(score), t = Number(total);
  if (!Number.isFinite(s) || !Number.isFinite(t) || t <= 0 || s < 0) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: "Nota inválida." }) };
  }
  const pct = Math.round(Math.min(1, s / t) * 100);
  const rawXp = Math.min(100, pct);
  const christmas = parseChristmas(body.christmas);
  const journey = christmas ? null : parseJourney(body.journey);
  const sig = signatureOf({ type, level, theme, topic, journey, christmas });

  try {
    // ── 3) "Só na primeira vez": já existe no histórico? ──────
    const histSnap = await db.collection("history").where("userId", "==", uid).get();
    let isRepeat = false;
    histSnap.forEach((d) => {
      const h = d.data();
      const hsig = h.signature || `${h.type}|${h.level}|${h.theme}|${normalizeTopic(h.topic)}`;
      if (hsig === sig) isRepeat = true;
    });

    // ── 4) Transação no doc do aluno: XP + teto diário ────────
    const userRef = db.collection("users").doc(uid);
    let rollovers = [];
    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists) throw new Error("USER_NOT_FOUND");
      const user = snap.data();
      const g = user.gamification || {};
      const now = new Date();

      // Repetição (Refazer/Histórico) não rende nada; o resto passa pelo
      // teto diário geral, que corta XP e moedas juntos.
      const cap = capDaily(g, isRepeat ? 0 : rawXp, isRepeat ? 0 : rawXp / 100, now);
      const awardedXp = cap.xp;
      const frGain = cap.fr;

      // Virada de período (reseta contadores; snapshot é salvo fora da transação)
      const wk = getWeekKey(now), mk = getMonthKey(now), yk = getYearKey(now);
      rollovers = [];
      if (g.lastWeekKey && g.lastWeekKey !== wk) { rollovers.push(["weekly", g.lastWeekKey]); g.weeklyXp = 0; g.weeklyActivities = 0; }
      if (g.lastMonthKey && g.lastMonthKey !== mk) { rollovers.push(["monthly", g.lastMonthKey]); g.monthlyXp = 0; g.monthlyActivities = 0; }
      if (g.lastYearKey && g.lastYearKey !== yk) { g.yearlyXp = 0; }

      g.xp = (g.xp || 0) + awardedXp;
      g.frBalance = (g.frBalance || 0) + frGain;

      // Contadores de atividade e de período só contam quando há prêmio
      // (repetição = prática livre, sem mexer em ranking/tiebreak).
      if (!isRepeat) {
        g.weeklyXp = (g.weeklyXp || 0) + awardedXp;
        g.monthlyXp = (g.monthlyXp || 0) + awardedXp;
        g.yearlyXp = (g.yearlyXp || 0) + awardedXp;
        g.weeklyActivities = (g.weeklyActivities || 0) + 1;
        g.monthlyActivities = (g.monthlyActivities || 0) + 1;
        g.totalActivities = (g.totalActivities || 0) + 1;
      }
      g.lastWeekKey = wk; g.lastMonthKey = mk; g.lastYearKey = yk;

      user.gamification = g;
      tx.set(userRef, user);
      return { totalXp: g.xp, xpGained: awardedXp, frGained: frGain, totalFr: g.frBalance, isRepeat, dailyCapped: cap.capped, dailyCapReached: cap.reached, dailyXp: g.dailyXpEarned };
    });

    // ── 5) Registro no histórico (fonte confiável) ────────────
    const record = {
      id: randomUUID(), userId: uid, date: Date.now(),
      // A nota guardada nunca passa do total: um envio forjado (ex.: 999999
      // de 1) não rende XP a mais, mas estragava a média em Minhas atividades.
      level, theme, topic, score: Math.min(s, t), total: t, type,
      xpGained: result.xpGained, frGained: result.frGained, signature: sig,
    };
    if (journey) record.journey = journey;
    if (christmas) record.christmas = christmas;
    await db.collection("history").doc(record.id).set(record);

    // ── Progresso da trilha ───────────────────────────────────
    // Vem DEPOIS do XP e num try próprio: se falhar, o aluno não
    // perde os pontos que acabou de ganhar. Diferente do XP, o
    // progresso é gravado mesmo em repetição — é assim que o aluno
    // melhora as estrelas de um exercício refazendo.
    let journeyProgressSaved = false;
    if (journey) {
      try { journeyProgressSaved = await saveJourneyProgress(db, uid, journey, pct); }
      catch (e) { console.error("journey progress:", e); }
    }

    // ── Christmas Challenge ───────────────────────────────────
    // Mesmo esquema da trilha: depois do XP, num try próprio. A hora
    // da conclusão é a do servidor (é ela que decide o prazo).
    let christmasResult = null;
    if (christmas) {
      try { christmasResult = await recordChristmas(db, uid, christmas.day, christmas.slot, pct); }
      catch (e) { console.error("christmas progress:", e); christmasResult = { saved: false, reason: "ERROR" }; }
    }

    // ── 6) Efeitos colaterais (fora da transação) ─────────────
    // Virou semana/mês para este aluno, ou o fechamento anterior
    // ficou pendente? Manda apurar em segundo plano.
    if (rollovers.length > 0 || (await faltaFecharSemana(db))) {
      await dispararApuracao(rollovers.length > 0 ? 70 : 400);
    }
    try { await updateChallenges(db, uid, result.xpGained); } catch (e) { console.error("challenges:", e); }

    return { statusCode: 200, headers, body: JSON.stringify({ ...result, record, pct, journeyProgressSaved, christmas: christmasResult }) };
  } catch (error) {
    console.error("Erro em award-activity:", error);
    if (String(error.message).includes("USER_NOT_FOUND")) {
      return { statusCode: 404, headers, body: JSON.stringify({ error: "Usuário não encontrado." }) };
    }
    return { statusCode: 500, headers, body: JSON.stringify({ error: "Erro ao registrar a atividade." }) };
  }
};
