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
// ============================================================

const { signScoped } = require("./journey-sign");
const { resumoAquecimento, planoAquecimento } = require("./vocab-warm");

const MAX_PARALELO = 8;
const metaRef = (db) => db.collection("fred_vocab_meta").doc("aquecimento");

// Chama a background function que gera UMA aula (responde 202 na hora).
const dispararGeracao = async (base, id, force = false) => {
  if (!base) { console.error("vocab-aquecer: sem URL base para disparar a geração"); return false; }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(`${base}/.netlify/functions/fred-vocab-background`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, force, signature: signScoped("fred-vocab", id) }),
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
  const snap = await db.collection("fred_vocab").select("status", "attempts", "updatedAt", "createdAt", "lastError", "model", "usage").get();
  const docs = {};
  snap.docs.forEach((d) => { docs[d.id] = d.data(); });
  return docs;
};

const lerAquecimento = async (db) => {
  const s = await metaRef(db).get();
  return s.exists ? s.data() : { ativo: false };
};

// Marca como "gerando" e dispara os próximos temas, até `max` em andamento.
const lancarProximas = async (db, base, max, uid) => {
  const now = Date.now();
  const docs = await lerEstados(db);
  const alvo = planoAquecimento(docs, now, Math.min(MAX_PARALELO, Math.max(1, max || 5)));
  const disparar = [];
  for (const e of alvo) {
    const ref = db.collection("fred_vocab").doc(e.id);
    if (!docs[e.id]) {
      try {
        await ref.create({ id: e.id, level: e.level, theme: e.theme, status: "generating", attempts: 0, requestedBy: uid || "aquecimento", prewarm: true, createdAt: now, updatedAt: now });
      } catch (err) {
        // Outra corrente (ou um aluno) criou este tema agora: a geração dele já foi disparada.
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
  await Promise.all(disparar.map((id) => dispararGeracao(base, id)));
  return { docs, disparar, now };
};

// Chamado pela background ao terminar uma aula: segue a corrente se a
// geração estiver ligada, e desliga quando não sobra nada.
const continuarAquecimento = async (db, base) => {
  const meta = await lerAquecimento(db);
  if (!meta.ativo) return [];
  const { docs, disparar, now } = await lancarProximas(db, base, meta.max || 5, meta.porUid);
  const { contagem: c } = resumoAquecimento(docs, now);
  if (c.falta + c.erro + c.parada + c.gerando === 0) {
    await metaRef(db).set({ ativo: false, terminadoEm: now }, { merge: true });
  }
  return disparar;
};

module.exports = { MAX_PARALELO, metaRef, dispararGeracao, lerEstados, lerAquecimento, lancarProximas, continuarAquecimento };
