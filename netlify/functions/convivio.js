// ============================================================
// FREEDOMAPP — Function: convivio
// Mensagens entre alunos, bloqueio e denúncia. O aluno vem do login.
//
//   enviar { para, texto }
//   bloquear / desbloquear { alvo }        users_private/{uid}.bloqueados
//   denunciar { alvo, motivo, detalhe, mensagemId? }   denuncias/{id}
//   denuncias { situacao }                 só admin
//   resolver { id, situacao, nota }        só admin
//
// Enviar passa por aqui (e não direto no banco) porque só o servidor
// consegue conferir bloqueio, idade e linguagem dos dois lados.
// ============================================================
const { hasFirebaseEnv, initFirebase, buildHeaders, respond, HttpError, requireUser, isAdminDoc, isApproved, rateLimit, FieldValue } = require("./lib/server-base");
const { randomUUID } = require("crypto");
const { ofensivo, temContato, idade, impedimento, TEXTO, MOTIVOS } = require("./lib/moderacao");

const MIN = 60 * 1000;
const id = (v) => { if (typeof v !== "string" || !/^[\w-]{1,128}$/.test(v)) throw new HttpError(400, "Pedido inválido."); return v; };
const privado = async (db, uid) => { const s = await db.collection("users_private").doc(uid).get(); return s.exists ? s.data() : {}; };
const outroAluno = async (db, me, v) => {
  const uid = id(v);
  if (uid === me.uid) throw new HttpError(400, "Pedido inválido.");
  const s = await db.collection("users").doc(uid).get();
  if (!s.exists) throw new HttpError(404, "Esta conta não existe mais.");
  return { uid, user: s.data() };
};
const conectados = (a, b, uidA, uidB) =>
  (a.gamification?.followers || []).includes(uidB) || (b.gamification?.followers || []).includes(uidA);

const enviar = async ({ db, me, body }) => {
  const texto = typeof body.texto === "string" ? body.texto.trim() : "";
  if (!texto || texto.length > 2000) throw new HttpError(400, "Escreva uma mensagem de até 2.000 caracteres.");
  const limite = rateLimit(db, `msg:${me.uid}`, 40, 5 * MIN);
  await limite.check();
  const para = await outroAluno(db, me, body.para);
  if (!isApproved(para.user) && !isAdminDoc(para.user)) throw new HttpError(403, TEXTO.indisponivel);
  const [meu, dele] = await Promise.all([privado(db, me.uid), privado(db, para.uid)]);
  if ((meu.bloqueados || []).includes(para.uid)) throw new HttpError(403, "Você bloqueou esta pessoa. Desbloqueie para conversar.");
  if ((dele.bloqueados || []).includes(me.uid) && !isAdminDoc(me.user)) throw new HttpError(403, TEXTO.bloqueio);
  const eu = { admin: isAdminDoc(me.user), idade: idade(meu.age) }, outro = { admin: isAdminDoc(para.user), idade: idade(dele.age) };
  const motivo = impedimento({ eu, outro, conectados: conectados(me.user, para.user, me.uid, para.uid) });
  if (motivo) throw new HttpError(403, TEXTO[motivo]);
  if (ofensivo(texto)) throw new HttpError(422, TEXTO.ofensivo);
  const menor = [eu, outro].some((p) => p.idade !== null && p.idade < 18);
  if (menor && !eu.admin && !outro.admin && temContato(texto)) throw new HttpError(422, TEXTO.contato);
  await limite.hit();
  const msg = { id: randomUUID(), senderId: me.uid, receiverId: para.uid, text: texto, timestamp: Date.now(), read: false };
  await db.collection("messages").doc(msg.id).set(msg);
  return { mensagem: msg };
};

const bloquear = async ({ db, me, body }) => {
  const alvo = await outroAluno(db, me, body.alvo);
  if (isAdminDoc(alvo.user)) throw new HttpError(400, "Não é possível bloquear a escola.");
  await db.collection("users_private").doc(me.uid).set({ bloqueados: FieldValue.arrayUnion(alvo.uid) }, { merge: true });
  // Bloquear desfaz o "seguir" dos dois lados.
  const tirar = (a, b) => db.collection("users").doc(a).update({
    "gamification.followers": FieldValue.arrayRemove(b), "gamification.following": FieldValue.arrayRemove(b), "gamification.followRequests": FieldValue.arrayRemove(b),
  });
  await Promise.all([tirar(me.uid, alvo.uid), tirar(alvo.uid, me.uid)]);
  return { ok: true };
};
const desbloquear = async ({ db, me, body }) => {
  await db.collection("users_private").doc(me.uid).set({ bloqueados: FieldValue.arrayRemove(id(body.alvo)) }, { merge: true });
  return { ok: true };
};

const nomeDe = (u) => ({ nome: u.fullName || u.userName || "", usuario: u.username || "" });
const denunciar = async ({ db, me, body }) => {
  if (!MOTIVOS.includes(body.motivo)) throw new HttpError(400, "Escolha o motivo da denúncia.");
  const limite = rateLimit(db, `denuncia:${me.uid}`, 10, 60 * MIN);
  await limite.check();
  const alvo = await outroAluno(db, me, body.alvo);
  // Cópia da conversa recente: a denúncia continua valendo se a conta sumir.
  const [idas, vindas] = await Promise.all([[me.uid, alvo.uid], [alvo.uid, me.uid]].map(([a, b]) =>
    db.collection("messages").where("senderId", "==", a).where("receiverId", "==", b).get()));
  const conversa = [...idas.docs, ...vindas.docs].map((d) => d.data()).sort((a, b) => a.timestamp - b.timestamp).slice(-30)
    .map((m) => ({ de: m.senderId === me.uid ? "quem denunciou" : "denunciado", texto: m.text, em: m.timestamp, marcada: m.id === body.mensagemId }));
  await limite.hit();
  const ref = db.collection("denuncias").doc(randomUUID());
  await ref.set({
    id: ref.id, situacao: "aberta", em: Date.now(), motivo: body.motivo, detalhe: String(body.detalhe || "").trim().slice(0, 500),
    de: { uid: me.uid, ...nomeDe(me.user) }, alvo: { uid: alvo.uid, ...nomeDe(alvo.user) }, conversa,
  });
  return { ok: true };
};

const soAdmin = (me) => { if (!isAdminDoc(me.user)) throw new HttpError(403, "Só o administrador pode fazer isso."); };
const denuncias = async ({ db, me, body }) => {
  soAdmin(me);
  const s = await db.collection("denuncias").where("situacao", "==", body.situacao === "resolvida" ? "resolvida" : "aberta").get();
  return { denuncias: s.docs.map((d) => d.data()).sort((a, b) => b.em - a.em).slice(0, 100) };
};
const resolver = async ({ db, me, body }) => {
  soAdmin(me);
  await db.collection("denuncias").doc(id(body.id)).update({
    situacao: body.situacao === "aberta" ? "aberta" : "resolvida", nota: String(body.nota || "").slice(0, 500), resolvidaEm: Date.now(), resolvidaPor: me.uid,
  });
  return { ok: true };
};

const ACOES = { enviar, bloquear, desbloquear, denunciar, denuncias, resolver };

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
    if (!Object.hasOwn(ACOES, body.acao || "")) return reply(400, { error: "Pedido inválido." });
    return reply(200, await ACOES[body.acao]({ db, me, body }));
  } catch (e) {
    if (e instanceof HttpError) return reply(e.status, { error: e.message });
    console.error("[convivio]", body.acao, e);
    return reply(500, { error: "Não consegui concluir agora. Tente de novo em instantes." });
  }
};
