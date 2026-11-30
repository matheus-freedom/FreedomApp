// ============================================================
// FREEDOMAPP — Function: christmas-pregen-background
// ------------------------------------------------------------
// Gera com antecedência os exercícios do Christmas Challenge (ver
// christmas-pregen.js). Background = até 15 minutos.
//
// Regra de quais combinações gerar:
//   • dias 1 a 3: sempre TODAS (pedido do Matheus);
//   • dias 4+: só (nível, vertente) com participante inscrito,
//     a menos que o admin peça "todas" pelo painel.
// Exercício já existente é pulado. Uma trava em xmas_meta/pregen
// impede duas rodadas simultâneas gerando a mesma coisa.
// A chamada vem ASSINADA (HMAC): a URL é pública e cada geração é
// uma chamada paga de IA.
// ============================================================

const { initializeApp, getApps, cert } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { GoogleGenAI } = require("@google/genai");
const core = require("./lib/christmas-core");
const store = require("./lib/christmas-store");
const { verifyScoped } = require("./lib/journey-sign");

const CONCURRENCY = 6;
const BUDGET_MS = 13 * 60 * 1000;
const LOCK_MS = 14 * 60 * 1000;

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
  return getFirestore();
};

exports.handler = async (event) => {
  const started = Date.now();
  let payload, signature;
  try { ({ payload, signature } = JSON.parse(event.body || "{}")); } catch { return { statusCode: 400 }; }
  if (typeof payload !== "string" || !verifyScoped("xmas-pregen", payload, signature)) {
    console.warn("christmas-pregen-background: assinatura inválida");
    return { statusCode: 401 };
  }
  const req = JSON.parse(payload);
  if (Math.abs(started - Number(req.ts)) > 10 * 60 * 1000) return { statusCode: 401 };
  const days = (req.days || []).map(Number).filter(core.isValidDay);
  if (!days.length) return { statusCode: 200 };

  const db = initFirebase();
  const lockRef = db.collection("xmas_meta").doc("pregen");
  const got = await db.runTransaction(async (tx) => {
    const s = await tx.get(lockRef);
    if (s.exists && s.data().lockAt && started - s.data().lockAt < LOCK_MS) return false;
    tx.set(lockRef, { lockAt: started, days }, { merge: true });
    return true;
  });
  if (!got) { console.log("christmas-pregen: outra rodada em andamento"); return { statusCode: 200 }; }

  try {
    // Combinações com gente inscrita (para os dias 4+).
    const parts = await db.collection("xmas_participants").select("level", "theme").get();
    const active = new Set(parts.docs.map(d => `${d.get("level")}_${d.get("theme")}`));

    const specs = [];
    for (const day of days) {
      const all = day <= 3 || req.allCombos;
      for (const level of core.LEVELS) for (const theme of core.THEME_IDS) {
        if (!all && !active.has(`${level}_${theme}`)) continue;
        for (let slot = 0; slot < core.SLOTS_PER_DAY; slot++) specs.push(core.exerciseSpec(day, slot, level, theme));
      }
    }
    // Pula o que já existe (getAll em lotes).
    const missing = [];
    for (let i = 0; i < specs.length; i += 100) {
      const chunk = specs.slice(i, i + 100);
      const snaps = await db.getAll(...chunk.map(s => store.bankRef(db, s.id)));
      snaps.forEach((s, k) => { if (!s.exists || !s.data()?.content) missing.push(chunk[k]); });
    }
    console.log(`christmas-pregen: dias ${days.join(",")} — ${specs.length} exercícios, faltam ${missing.length}`);

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    let ok = 0, fail = 0, next = 0;
    const worker = async () => {
      while (next < missing.length && Date.now() - started < BUDGET_MS) {
        const spec = missing[next++];
        try { await store.generateAndSave(db, spec, { ai, deadlineMs: Date.now() + 60000 }); ok++; }
        catch (e) { fail++; console.error("christmas-pregen: falhou", spec.id, String(e?.message || e)); }
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    console.log(`christmas-pregen: geradas ${ok}, falhas ${fail}, restantes ${missing.length - ok - fail}`);
    await lockRef.set({ lockAt: null, lastRunAt: Date.now(), lastResult: { days, ok, fail, remaining: missing.length - ok - fail } }, { merge: true });
    return { statusCode: 200 };
  } catch (e) {
    console.error("christmas-pregen-background:", e);
    await lockRef.set({ lockAt: null }, { merge: true }).catch(() => {});
    return { statusCode: 500 };
  }
};
