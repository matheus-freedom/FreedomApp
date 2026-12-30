// ============================================================
// FREEDOMAPP — Function: push
// O app do celular liga ou desliga as notificações deste aparelho.
//   { acao: "ligar", token, plataforma }   { acao: "desligar", token }
// ============================================================
const { hasFirebaseEnv, initFirebase, buildHeaders, respond, HttpError, requireUser, FieldValue } = require("./lib/server-base");
const { idDoAparelho } = require("./lib/push");

const MAX_APARELHOS = 5;

exports.handler = async (event) => {
  const headers = buildHeaders(event.headers.origin);
  const reply = respond(headers);
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  if (event.httpMethod !== "POST") return reply(405, { error: "Método não permitido." });
  if (!hasFirebaseEnv()) return reply(500, { error: "Configuração de servidor incompleta." });
  let body;
  try { body = JSON.parse(event.body || "{}") || {}; } catch { return reply(400, { error: "Pedido inválido." }); }
  try {
    const { db, auth } = initFirebase();
    const me = await requireUser(db, auth, event);
    const token = String(body.token || "");
    if (!/^[\w:.\-]{20,4096}$/.test(token)) throw new HttpError(400, "Pedido inválido.");
    const ref = db.collection("push_tokens").doc(me.uid), id = idDoAparelho(token);
    if (body.acao === "desligar") {
      if ((await ref.get()).exists) await ref.update({ [`aparelhos.${id}`]: FieldValue.delete(), ids: FieldValue.arrayRemove(id) });
      return reply(200, { ok: true });
    }
    if (body.acao !== "ligar") throw new HttpError(400, "Pedido inválido.");
    // Aparelho emprestado: o aviso de um aluno não pode chegar para outro.
    const outros = await db.collection("push_tokens").where("ids", "array-contains", id).get();
    await Promise.all(outros.docs.filter((d) => d.id !== me.uid).map((d) => d.ref.update({ [`aparelhos.${id}`]: FieldValue.delete(), ids: FieldValue.arrayRemove(id) })));
    const s = await ref.get(), atuais = Object.entries((s.exists && s.data().aparelhos) || {}).filter(([k]) => k !== id);
    const aparelhos = Object.fromEntries([[id, { token, plataforma: body.plataforma === "ios" ? "ios" : "android", em: Date.now() }], ...atuais.sort((a, b) => b[1].em - a[1].em)].slice(0, MAX_APARELHOS));
    await ref.set({ ...(s.exists ? s.data() : {}), aparelhos, ids: Object.keys(aparelhos) });
    return reply(200, { ok: true });
  } catch (e) {
    if (e instanceof HttpError) return reply(e.status, { error: e.message });
    console.error("[push]", e);
    return reply(500, { error: "Não consegui salvar agora." });
  }
};
