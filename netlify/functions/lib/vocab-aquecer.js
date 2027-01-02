// ============================================================
// FREEDOMAPP — Geração antecipada das aulas de vocabulário (servidor)
// ------------------------------------------------------------
// O painel admin liga a geração (fred-vocab, ação adminWarm) e ela
// anda sozinha no servidor, em "correntes": cada fred-vocab-background
// que termina uma aula (pronta ou com erro) dispara a próxima que falta.
// Assim a geração não depende da aba do painel ficar aberta (em 30/12 o
// Chrome recarregou a aba e a geração parou).
//
// Estado em fred_vocab_meta/aquecimento (fechado para o app nas regras):
//   { ativo, max, porUid, iniciadoEm, pausadoEm, terminadoEm }
// Pausar = ativo false: as aulas em andamento terminam, nenhuma nova começa.
// Quando não sobra nada para gerar, a última corrente desliga o ativo.
// As contas (o que disparar, quantas ao mesmo tempo) ficam em vocab-warm.js.
//
// Correção de 02/01/2027 (em 30/12 a corrente disparou 6,6 mil vezes e
// fez 25 mil chamadas ao Gemini depois que o crédito acabou):
//   • Reserva: cada tema só é disparado depois de uma reserva numa
//     transação (`reservarTema`), que grava um `claim` aleatório. Duas
//     correntes ao mesmo tempo não disparam o mesmo tema; a background
//     confere o claim e descarta disparos repetidos.
//   • Tentativas somadas pelo banco (FieldValue.increment), e só por
//     quem tem a reserva: não se perdem em execuções simultâneas.
//   • Freio: 10 falhas seguidas, ou mais disparos que 3 por tema, pausam
//     a geração sozinha (motivo no painel). Um erro que o Google cobra não
//     vira mais uma cascata.
// ============================================================

const crypto = require("crypto");
const { signScoped } = require("./journey-sign");
const base = require("./server-base");
const { resumoAquecimento, planoAquecimento, estadoDoTema, CATALOGO_EM_ORDEM } = require("./vocab-warm");

const MAX_PARALELO = 8;
const FALHAS_SEGUIDAS_MAX = 10;
// Teto de disparos numa rodada: 3 tentativas por tema do catálogo.
const DISPAROS_MAX = () => CATALOGO_EM_ORDEM.length * 3;
const metaRef = (db) => db.collection("fred_vocab_meta").doc("aquecimento");

// Reserva um tema para gerar agora. Devolve o claim, ou null se o tema
// não precisa (ou não pode) ser gerado: já pronto, já gerando, falhou 3
// vezes. `forcar` reserva mesmo assim (botão "Tentar de novo" do painel).
// `zerarTentativas` devolve as tentativas (falha por crédito, não do tema).
const reservarTema = async (db, entry, { uid = null, prewarm = false, forcar = false, zerarTentativas = false, now = Date.now() } = {}) => {
  const ref = db.collection("fred_vocab").doc(entry.id);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const d = snap.exists ? snap.data() : null;
    const estado = estadoDoTema(zerarTentativas && d ? { ...d, attempts: 0 } : d, now);
    if (!forcar && !["falta", "erro", "parada"].includes(estado)) return null;
    const claim = crypto.randomBytes(12).toString("hex");
    const marca = { status: "generating", claim, claimAt: now, updatedAt: now };
    if (zerarTentativas) marca.attempts = 0;
    if (!d) tx.set(ref, { id: entry.id, level: entry.level, theme: entry.theme, attempts: 0, requestedBy: uid || "aquecimento", prewarm: !!prewarm, createdAt: now, ...marca });
    else tx.set(ref, marca, { merge: true });
    return claim;
  });
};

// Chama a background function que gera UMA aula (responde 202 na hora).
const dispararGeracao = async (baseUrl, id, force = false, claim = null) => {
  if (!baseUrl) { console.error("vocab-aquecer: sem URL base para disparar a geração"); return false; }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(`${baseUrl}/.netlify/functions/fred-vocab-background`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, force, claim, signature: signScoped("fred-vocab", id) }),
      signal: ctrl.signal,
    });
    if (!res.ok && res.status !== 202) console.error("vocab-aquecer: disparo respondeu", res.status, id);
    return true;
  } catch (e) {
    console.error("vocab-aquecer: falha ao disparar a geração", id, String(e?.message || e));
    return false;
  } finally {
    clearTimeout(t);
  }
};

// Só os campos de controle de fred_vocab (sem o conteúdo das aulas).
const lerEstados = async (db) => {
  const snap = await db.collection("fred_vocab").select("status", "attempts", "updatedAt", "createdAt", "lastError", "model", "usage", "claim").get();
  const docs = {};
  snap.docs.forEach((d) => { docs[d.id] = d.data(); });
  return docs;
};

const lerAquecimento = async (db) => {
  const s = await metaRef(db).get();
  return s.exists ? s.data() : { ativo: false };
};

// Reserva e dispara os próximos temas, até `max` em andamento.
const lancarProximas = async (db, baseUrl, max, uid) => {
  const now = Date.now();
  const docs = await lerEstados(db);
  const alvo = planoAquecimento(docs, now, Math.min(MAX_PARALELO, Math.max(1, max || 5)));
  const disparar = [];
  for (const e of alvo) {
    // Outra corrente (ou um aluno) pode ter reservado este tema agora: aí pula.
    const claim = await reservarTema(db, e, { uid, prewarm: true, now });
    if (!claim) continue;
    docs[e.id] = { ...(docs[e.id] || {}), status: "generating", updatedAt: now, claim };
    disparar.push({ id: e.id, claim });
  }
  if (disparar.length) {
    await metaRef(db).set({ disparos: base.FieldValue.increment(disparar.length) }, { merge: true });
  }
  await Promise.all(disparar.map((x) => dispararGeracao(baseUrl, x.id, false, x.claim)));
  return { docs, disparar: disparar.map((x) => x.id), now };
};

// Chamado pela background ao terminar uma aula: segue a corrente se a
// geração estiver ligada, e desliga quando não sobra nada. Pausa sozinha
// com falhas seguidas demais ou disparos demais.
const continuarAquecimento = async (db, baseUrl) => {
  const meta = await lerAquecimento(db);
  if (!meta.ativo) return [];
  const freio = (meta.falhasSeguidas || 0) >= FALHAS_SEGUIDAS_MAX ? "muitas-falhas"
    : (meta.disparos || 0) >= DISPAROS_MAX() ? "limite-disparos" : null;
  if (freio) {
    await metaRef(db).set({ ativo: false, pausadoEm: Date.now(), motivo: freio }, { merge: true });
    console.error("vocab-aquecer: geração pausada sozinha:", freio, { falhasSeguidas: meta.falhasSeguidas || 0, disparos: meta.disparos || 0 });
    return [];
  }
  const { docs, disparar, now } = await lancarProximas(db, baseUrl, meta.max || 5, meta.porUid);
  const { contagem: c } = resumoAquecimento(docs, now);
  if (c.falta + c.erro + c.parada + c.gerando === 0) {
    await metaRef(db).set({ ativo: false, terminadoEm: now }, { merge: true });
  }
  return disparar;
};

// A background conta falhas seguidas (zera a cada aula pronta).
const registrarResultado = (db, ok) =>
  metaRef(db).set({ falhasSeguidas: ok ? 0 : base.FieldValue.increment(1) }, { merge: true });

module.exports = { MAX_PARALELO, FALHAS_SEGUIDAS_MAX, DISPAROS_MAX, metaRef, reservarTema, dispararGeracao, lerEstados, lerAquecimento, lancarProximas, continuarAquecimento, registrarResultado };
