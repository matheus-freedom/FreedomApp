// ============================================================
// FREEDOMAPP — Function: journey-regen-background
// ------------------------------------------------------------
// Refaz UM exercício já gravado em journey_bank com os contextos
// novos (lib/contextos.json), sem fazer o aluno esperar.
//
// Por quê: os ~2.500 exercícios da Jornada foram gerados com a lista
// antiga de cenários (coworking, Buenos Aires, Montevidéu, night bus...)
// e os alunos cansaram dessas histórias. Refazer tudo de uma vez
// custaria 2.500 gerações num dia; o Matheus escolheu refazer AOS
// POUCOS: quando um aluno abre um exercício antigo, a journey-content
// entrega o antigo na hora e chama esta function, que gera o novo em
// segundo plano. O próximo aluno já recebe a versão nova. Exercício
// que ninguém abre mais não gasta nada.
//
// Controle de gasto:
//   - só a journey-content chama (assinatura HMAC, escopo próprio);
//   - cada exercício é refeito UMA vez por versão do banco de
//     contextos (contextVersion = contextos.json "versao");
//   - trava de 10 min contra duas gerações simultâneas;
//   - desiste depois de 3 falhas na mesma versão.
// Listening: o áudio antigo é apagado e um novo é pedido à
// journey-audio-background, com as vozes do roteiro novo.
// ============================================================

const { GoogleGenAI } = require("@google/genai");
const { initializeApp, getApps, cert } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");
const { verifyScoped, signBankId } = require("./lib/journey-sign");
const { resolvePosition, LEVELS } = require("./lib/journey-core");
const { siteBaseUrl, baseDoPedido } = require("./lib/site-url");
let BASE_DO_PEDIDO = null; // endereço deste pedido: o endereço de teste chama as próprias background functions (lib/site-url.js)
const { BANCO } = require("./lib/contextos");
const { buildRequest, generate, MODEL } = require("./journey-content")._internals;

const CONTEXT_VERSION = BANCO.versao;
const MAX_FAILS = 3;
const LOCK_MS = 10 * 60 * 1000;

const initFirebase = () => {
  if (getApps().length === 0) {
    initializeApp({
      credential: cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
      }),
      storageBucket: `${process.env.FIREBASE_PROJECT_ID}.firebasestorage.app`,
    });
  }
  return { db: getFirestore(), bucket: getStorage().bucket() };
};

// Mesmo disparo da journey-content (aguardado: a Lambda congela
// quando o handler responde).
const triggerAudio = async (bankId) => {
  const base = BASE_DO_PEDIDO || siteBaseUrl();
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
  } catch (e) { console.error("journey-regen: falha ao disparar o áudio", bankId, String(e?.message || e)); }
  finally { clearTimeout(t); }
};

exports.handler = async (event) => {
  BASE_DO_PEDIDO = baseDoPedido(event);
  if (event.httpMethod !== "POST") return { statusCode: 405, body: "Method not allowed" };
  if (!process.env.GEMINI_API_KEY || !process.env.FIREBASE_PROJECT_ID) return { statusCode: 500, body: "config" };

  let bankId, signature;
  try {
    const parsed = JSON.parse(event.body || "{}");
    bankId = String(parsed.bankId || "");
    signature = parsed.signature;
  } catch { return { statusCode: 400, body: "bad json" }; }

  const m = bankId.match(/^([a-z]+)_s(\d)_n(\d{1,2})_([a-z]+)$/);
  if (!m) return { statusCode: 400, body: "bad id" };
  if (!verifyScoped("journey-regen", bankId, signature)) {
    console.warn("journey-regen: chamada sem assinatura válida", bankId);
    return { statusCode: 401, body: "unauthorized" };
  }
  const pos = resolvePosition({ journeyId: m[1], season: Number(m[2]), node: Number(m[3]), kind: m[4] });
  if (!pos) return { statusCode: 400, body: "posição inválida" };

  const { db, bucket } = initFirebase();
  const ref = db.collection("journey_bank").doc(bankId);

  // Trava: só segue quem pegar o exercício ainda antigo, sem outra
  // geração em andamento e sem ter desistido nesta versão.
  let oldAudioUrl = "";
  const claimed = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) return false;
    const d = s.data() || {};
    if ((d.contextVersion || 0) >= CONTEXT_VERSION) return false;
    const fails = d.regenFailVersion === CONTEXT_VERSION ? (d.regenFails || 0) : 0;
    if (fails >= MAX_FAILS) return false;
    if (d.regenLockAt && Date.now() - d.regenLockAt < LOCK_MS) return false;
    oldAudioUrl = d.content?.audioUrl || "";
    tx.update(ref, { regenLockAt: Date.now(), regenFails: fails, regenFailVersion: CONTEXT_VERSION });
    return true;
  }).catch((e) => { console.error("journey-regen: trava", bankId, e); return false; });
  if (!claimed) return { statusCode: 200, body: "já novo, em andamento ou desistido" };

  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    let content = null, lastErr = null;
    for (let attempt = 1; attempt <= 2 && !content; attempt++) {
      try {
        const req = buildRequest({ journeyId: pos.journeyId, seasonIndex: pos.season, node: pos.nodeDef, kind: pos.kind });
        content = await generate(ai, req, pos.kind, pos.season);
        if (!content) lastErr = new Error("Conteúdo inválido da IA.");
      } catch (e) { lastErr = e; }
    }
    if (!content) throw lastErr || new Error("Falha na geração.");

    const update = {
      content,
      contextVersion: CONTEXT_VERSION,
      level: LEVELS[pos.season],
      grammarTopics: pos.nodeDef.grammarTopics,
      vocabThemes: pos.nodeDef.vocabThemes,
      model: MODEL,
      regeneratedAt: Date.now(),
      regenLockAt: null, regenFails: 0,
    };
    // Listening: o áudio era do roteiro antigo. Zera tudo do áudio
    // para a journey-audio-background gerar um novo do zero.
    if (pos.kind === "listening") {
      Object.assign(update, {
        audioVersion: FieldValue.delete(), audioVoices: FieldValue.delete(),
        audioFailCount: 0, audioFailSig: FieldValue.delete(), audioLockAt: null, audioReadyAt: FieldValue.delete(),
      });
    }
    await ref.update(update);

    if (pos.kind === "listening") {
      const prefix = `https://storage.googleapis.com/${bucket.name}/`;
      if (oldAudioUrl.startsWith(prefix)) await bucket.file(oldAudioUrl.slice(prefix.length)).delete().catch(() => {});
      await triggerAudio(bankId);
    }
    console.log("journey-regen pronto:", bankId);
    return { statusCode: 200, body: "ok" };
  } catch (error) {
    console.error("journey-regen:", bankId, error);
    await ref.update({ regenLockAt: null, regenFails: FieldValue.increment(1) }).catch(() => {});
    return { statusCode: 500, body: "erro" };
  }
};

exports._internals = { CONTEXT_VERSION };
