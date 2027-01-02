// ============================================================
// FREEDOMAPP — Function: fred-vocab-background
// ------------------------------------------------------------
// Gera UMA aula de vocabulário do "Fred explica" e grava em
// fred_vocab/{id}. Background (até 15 min) pelo mesmo motivo da aula de
// gramática: a geração passa dos 26 s da function síncrona.
// Só a fred-vocab chama, com assinatura HMAC (escopo "fred-vocab").
// Tenta o modelo Pro e, se falhar ou vier conteúdo inválido duas vezes,
// cai para o Flash.
// ============================================================

const { GoogleGenAI } = require("@google/genai");
const base = require("./lib/server-base");
const { hasFirebaseEnv, initFirebase } = base;
const { verifyScoped } = require("./lib/journey-sign");
const { continuarAquecimento, metaRef, registrarResultado } = require("./lib/vocab-aquecer");
const { ehSemCredito } = require("./lib/vocab-warm");
const { baseDoPedido } = require("./lib/site-url");
const { FRED_PERSONA } = require("./lib/fred-core");
const { resolveVocab, buildVocabPrompt, VOCAB_SCHEMA, normalizeVocabLesson, MODELS } = require("./lib/vocab-core");

const ATTEMPTS_PER_MODEL = 2;
const CALL_TIMEOUT_MS = { "gemini-3.1-pro-preview": 240000, "gemini-3.5-flash": 120000 };

const parseLoose = (text) => {
  let clean = String(text || "").replace(/```json|```/g, "").trim();
  try { return JSON.parse(clean); } catch { /* repara */ }
  const a = clean.indexOf("{"), b = clean.lastIndexOf("}");
  if (a >= 0 && b > a) clean = clean.slice(a, b + 1);
  return JSON.parse(clean.replace(/,\s*([}\]])/g, "$1"));
};

const generateVocab = async (ai, entry, log = console.log) => {
  let lastErr = null;
  for (const model of MODELS) {
    for (let attempt = 1; attempt <= ATTEMPTS_PER_MODEL; attempt++) {
      const t0 = Date.now();
      try {
        const response = await ai.models.generateContent({
          model,
          contents: buildVocabPrompt(entry),
          config: {
            systemInstruction: FRED_PERSONA,
            responseMimeType: "application/json",
            responseSchema: VOCAB_SCHEMA,
            temperature: 0.7,
            httpOptions: { timeout: CALL_TIMEOUT_MS[model] || 120000 },
          },
        });
        const lesson = normalizeVocabLesson(parseLoose(response.text), entry);
        if (lesson) {
          log(`fred-vocab-background: ${entry.id} OK com ${model} (tentativa ${attempt}, ${Math.round((Date.now() - t0) / 1000)}s)`);
          // Tokens da chamada que deu certo (o painel soma para mostrar o custo).
          const u = response.usageMetadata || {};
          const usage = { entrada: u.promptTokenCount || 0, saida: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0), segundos: Math.round((Date.now() - t0) / 1000) };
          return { lesson, model, usage };
        }
        lastErr = new Error(`Conteúdo inválido (${model}, tentativa ${attempt})`);
        log(`fred-vocab-background: ${entry.id} conteúdo inválido com ${model} (tentativa ${attempt})`);
      } catch (e) {
        lastErr = e;
        log(`fred-vocab-background: ${entry.id} erro com ${model} (tentativa ${attempt}): ${String(e?.message || e).slice(0, 200)}`);
        // Sem crédito no Google: a mesma chave serve aos dois modelos, então nem tenta o resto.
        if (ehSemCredito(e?.message)) { e.semCredito = true; throw e; }
        if (/not found|NOT_FOUND|permission|PERMISSION_DENIED|not supported/i.test(String(e?.message || ""))) break;
      }
    }
  }
  throw lastErr || new Error("Falha na geração.");
};

exports._internals = { generateVocab, parseLoose };

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return { statusCode: 405, body: "" };
  let body;
  try { body = JSON.parse(event.body || "{}"); } catch { return { statusCode: 400, body: "" }; }
  const { id, force, signature, claim } = body;
  if (!verifyScoped("fred-vocab", id, signature)) { console.error("fred-vocab-background: assinatura inválida", id); return { statusCode: 403, body: "" }; }
  const entry = resolveVocab({ id });
  if (!entry) return { statusCode: 400, body: "" };
  if (!process.env.GEMINI_API_KEY || !hasFirebaseEnv()) { console.error("fred-vocab-background: configuração incompleta"); return { statusCode: 500, body: "" }; }

  const { db } = initFirebase();
  const ref = db.collection("fred_vocab").doc(id);
  const snap = await ref.get();
  const current = snap.exists ? snap.data() : {};
  // Geração antecipada ligada no painel: ao terminar esta aula, dispara a próxima.
  const seguir = () => continuarAquecimento(db, baseDoPedido(event)).catch((e) => console.error("fred-vocab-background: corrente da geração", String(e?.message || e)));
  if (current.status === "ready" && current.content && !force) return { statusCode: 200, body: "" };
  // Só gera quem tem a reserva do tema (vocab-aquecer.js, reservarTema).
  // Disparo repetido ou antigo sai sem gerar e sem seguir a corrente: foi
  // assim que, em 30/12, um erro rápido virou 6,6 mil disparos.
  if (!claim || current.claim !== claim) {
    console.warn("fred-vocab-background: sem a reserva do tema, não gera", id);
    return { statusCode: 200, body: "" };
  }

  // Grava o fim da tentativa só se a reserva ainda é desta execução.
  const fecharComErro = (campos) => db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || s.data().claim !== claim) return false;
    tx.set(ref, { status: "error", claim: null, updatedAt: Date.now(), ...campos }, { merge: true });
    return true;
  });

  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  try {
    const { lesson, model, usage } = await generateVocab(ai, entry);
    // Aula boa fica, mesmo que outra execução tenha reservado depois.
    await ref.set({
      id, level: entry.level, theme: entry.theme, status: "ready", content: lesson, model, usage: usage || null,
      generatedAt: Date.now(), updatedAt: Date.now(), attempts: base.FieldValue.increment(1), lastError: null, claim: null,
    }, { merge: true });
    await registrarResultado(db, true).catch(() => {});
  } catch (e) {
    console.error("fred-vocab-background: falhou", id, e);
    if (e?.semCredito || ehSemCredito(e?.message)) {
      // Créditos do Gemini esgotados (402). O tema não perde tentativa e a
      // geração antecipada pausa sozinha: continuar só queimaria a lista
      // inteira com o mesmo erro. O painel mostra o aviso para recarregar.
      await fecharComErro({ lastError: "Créditos do Gemini esgotados (erro 402 do Google). Recarregue no AI Studio." }).catch(() => {});
      await metaRef(db).set({ ativo: false, pausadoEm: Date.now(), motivo: "sem-credito" }, { merge: true }).catch(() => {});
      return { statusCode: 200, body: "" };
    }
    await fecharComErro({ attempts: base.FieldValue.increment(1), lastError: String(e?.message || e).slice(0, 500) }).catch(() => {});
    await registrarResultado(db, false).catch(() => {});
  }
  await seguir();
  return { statusCode: 200, body: "" };
};
