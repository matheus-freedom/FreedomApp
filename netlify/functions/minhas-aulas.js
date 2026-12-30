// ============================================================
// FREEDOMAPP — Function: minhas-aulas
// Devolve as aulas e a frequência de QUEM ESTÁ LOGADO. O aluno vem do
// token de login; não existe parâmetro para pedir as de outra pessoa.
//
//   {}               aulas, frequência e o aviso do step para a próxima aula
//   { visto: id }    o aluno viu o aviso (aluno_avisos/{uid})
// ============================================================
const { hasFirebaseEnv, initFirebase, buildHeaders, respond, HttpError, requireUser } = require("./lib/server-base");
const { proximaAula } = require("./lib/step-da-aula");

exports.handler = async (event) => {
  const headers = buildHeaders(event.headers.origin);
  const reply = respond(headers);
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  if (event.httpMethod !== "POST") return reply(405, { error: "Método não permitido." });
  if (!hasFirebaseEnv()) return reply(500, { error: "Configuração de servidor incompleta." });
  try {
    const { db, auth } = initFirebase();
    const { uid } = await requireUser(db, auth, event);
    let body;
    try { body = JSON.parse(event.body || "{}") || {}; } catch { return reply(400, { error: "Pedido inválido." }); }
    const visto = db.collection("aluno_avisos").doc(uid);
    if (body.visto !== undefined) {
      if (!/^[\w-]{1,120}$/.test(String(body.visto))) return reply(400, { error: "Pedido inválido." });
      await visto.set({ visto: String(body.visto), em: Date.now() });
      return reply(200, { ok: true });
    }
    const [vinculo, aulas, aviso] = await Promise.all([db.collection("aluno_vinculos").doc(uid).get(), db.collection("aluno_aulas").doc(uid).get(), visto.get()]);
    if (!vinculo.exists || !aulas.exists) return reply(200, { ligado: false });
    const dados = aulas.data();
    if (dados.aviso) {
      // A data é calculada na hora do pedido, para nunca mostrar uma aula que já passou.
      const { agenda, semAula, ...resto } = dados.aviso;
      dados.aviso = { ...resto, proximaAula: proximaAula(agenda, semAula, Date.now()), visto: aviso.exists && aviso.data().visto === resto.id };
    }
    return reply(200, { ligado: true, ...dados });
  } catch (e) {
    if (e instanceof HttpError) return reply(e.status, { error: e.message });
    console.error("[minhas-aulas]", e);
    return reply(500, { error: "Não consegui carregar suas aulas agora." });
  }
};
