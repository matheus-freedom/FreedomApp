// ============================================================
// FREEDOMAPP — lib/christmas-store
// ------------------------------------------------------------
// Acesso ao banco do Christmas Challenge, compartilhado pelas
// functions christmas, christmas-pregen-background e award-activity.
//
// Coleções (todas fechadas ao navegador — só o servidor lê/escreve;
// por isso o desafio não exige publicar regra nova no Firestore):
//   xmas_bank/{xmas_dDD_LVL_TEMA_SLOT}  exercício gerado (um por
//       dia × nível × vertente × posição, compartilhado por todos)
//   xmas_participants/{uid}              inscrição, nível/vertente,
//       conclusões de cada dia, stories aprovados
//   xmas_stories/{id}                    print do story (imagem
//       comprimida) aguardando o admin
// ============================================================

const { GoogleGenAI } = require("@google/genai");
const core = require("./christmas-core");
const { shuffleQuestion } = require("./shuffle");
const { signBankId } = require("./journey-sign");
const { siteBaseUrl } = require("./site-url");
const { audioIsCurrent } = require("./tts-speakers");

const MODEL = "gemini-3.5-flash";

const bankRef = (db, id) => db.collection("xmas_bank").doc(id);
const participantRef = (db, uid) => db.collection("xmas_participants").doc(uid);

// Dispara o TTS do listening (mesma background function da Journey,
// que agora entende ids xmas_*). AGUARDADO: a Lambda congela assim
// que responde, um fetch solto podia nem sair.
const triggerAudio = async (bankId) => {
  const base = siteBaseUrl();
  if (!base) return;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    await fetch(`${base}/.netlify/functions/journey-audio-background`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bankId, signature: signBankId(bankId) }),
      signal: ctrl.signal,
    });
  } catch (e) { console.error("christmas: falha ao disparar o áudio", bankId, String(e?.message || e)); }
  finally { clearTimeout(t); }
};

// Gera UM exercício com a IA e grava no banco. Devolve o conteúdo
// (o que ficou no banco — se outro pedido gravou primeiro, é o dele).
// deadlineMs: até quando dá para tentar de novo (a function síncrona
// tem só 26s; a background tem folga).
const generateAndSave = async (db, spec, { deadlineMs = Date.now() + 20000, ai } = {}) => {
  const client = ai || new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  let content = null, lastErr = null;
  for (let attempt = 1; attempt <= 3 && !content; attempt++) {
    if (attempt > 1 && Date.now() > deadlineMs) break;
    try {
      const req = core.buildRequest(spec);
      const response = await client.models.generateContent({
        model: MODEL,
        contents: req.contents,
        config: { systemInstruction: req.system, responseMimeType: "application/json", responseSchema: req.schema, temperature: 0.9 },
      });
      content = core.normalizeContent(spec, core.parseLoose(response.text), req, shuffleQuestion);
      if (!content) lastErr = new Error("Conteúdo inválido da IA.");
    } catch (e) { lastErr = e; }
  }
  if (!content) throw lastErr || new Error("Falha na geração.");

  const ref = bankRef(db, spec.id);
  const doc = {
    id: spec.id, day: spec.day, slot: spec.slot, level: spec.level, theme: spec.theme, kind: spec.kind,
    scenario: spec.scenario, grammarTopic: spec.grammarTopic, vocabTheme: spec.vocabTheme,
    content, model: MODEL, createdAt: Date.now(),
  };
  let created = true;
  try { await ref.create(doc); }
  catch (e) {
    created = false;
    const isRace = e?.code === 6 || e?.code === "already-exists" || String(e?.message || "").includes("already exists");
    if (!isRace) console.error("christmas: falha ao SALVAR no banco", spec.id, e);
    const again = await ref.get().catch(() => null);
    if (again?.exists && again.data()?.content) content = again.data().content;
  }
  if (created && spec.kind === "listening") await triggerAudio(spec.id);
  return content;
};

// Devolve o exercício do banco; gera se ainda não existe.
const getOrGenerate = async (db, spec, opts = {}) => {
  const snap = await bankRef(db, spec.id).get();
  if (snap.exists && snap.data()?.content) {
    const d = snap.data();
    // Listening sem áudio pronto, ou gravado com as vozes erradas
    // (ver audioIsCurrent): (re)dispara em segundo plano.
    if (spec.kind === "listening" && !audioIsCurrent(d) && !(d.audioFailCount >= 3)) await triggerAudio(spec.id);
    return { content: d.content, cached: true };
  }
  return { content: await generateAndSave(db, spec, opts), cached: false };
};

// ── Conclusão de um exercício (chamado pelo award-activity) ───
// Só conta se: a pessoa está inscrita, o dia está aberto (hoje ou
// nas +24h) e ela de fato ABRIU aquele exercício pelo servidor. A
// hora gravada é a do servidor — o navegador não decide prazo.
const recordCompletion = async (db, uid, day, slot, pct, now = Date.now()) => {
  const ref = participantRef(db, uid);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return { saved: false, reason: "NOT_JOINED" };
    const p = snap.data();
    if (!core.canPlayDay(p, day, now)) {
      const st = core.dayStateAt(p, day, now).state;
      // Refazer um exercício de dia já concluído: não muda nada.
      if (st === "done" || st === "late") return { saved: false, reason: "ALREADY_DONE", dayCompleted: false, dayDone: core.SLOTS_PER_DAY, status: core.computeStatus(p, now) };
      return { saved: false, reason: "DAY_CLOSED" };
    }
    const dayKey = String(day), slotKey = String(slot);
    const dayData = (p.days && p.days[dayKey]) || {};
    if (!dayData.opened || !dayData.opened[slotKey]) return { saved: false, reason: "NOT_OPENED" };
    const wasComplete = core.doneCountOf(p, day) === core.SLOTS_PER_DAY;
    const prev = dayData.slots?.[slotKey];
    const update = {
      [`days.${dayKey}.slots.${slotKey}`]: {
        at: prev?.at || now,
        pct: Math.max(pct, prev?.pct || 0),
        level: dayData.opened[slotKey].level || p.level,
        theme: dayData.opened[slotKey].theme || p.theme,
        attempts: (prev?.attempts || 0) + 1,
      },
      updatedAt: now,
    };
    tx.update(ref, update);
    const after = { ...p, days: { ...(p.days || {}), [dayKey]: { ...dayData, slots: { ...(dayData.slots || {}), [slotKey]: update[`days.${dayKey}.slots.${slotKey}`] } } } };
    const nowComplete = core.doneCountOf(after, day) === core.SLOTS_PER_DAY;
    return { saved: true, dayCompleted: nowComplete && !wasComplete, dayDone: core.doneCountOf(after, day), status: core.computeStatus(after, now) };
  });
};

module.exports = { MODEL, bankRef, participantRef, triggerAudio, generateAndSave, getOrGenerate, recordCompletion };
