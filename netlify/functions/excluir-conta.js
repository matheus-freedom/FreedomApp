// ============================================================
// FREEDOMAPP — Function: excluir-conta
// O aluno apaga a PRÓPRIA conta (exigência da App Store e do Google Play).
// Não tem volta. O aluno vem do login; não existe parâmetro para apagar a
// conta de outra pessoa.
//
//   { confirmacao: "EXCLUIR" }, com login feito há menos de 10 minutos
//   (a tela pede a senha de novo antes de chamar).
//
// Apaga: perfil, dados pessoais, foto, progresso, histórico, mensagens,
// conversas com o Fred, aulas espelhadas da Gestão e o login.
// Onde o registro é de mais gente (pódio do ranking, duelos, ligas), o
// nome vira "Conta excluída" e a foto sai.
// NÃO apaga os registros da escola (contrato, mensalidades, chamada), que
// ficam na Freedom Gestão pelo prazo que a lei pede. A tela avisa isso.
//
// Pode rodar de novo se parar no meio: o login é o último a sair.
// ============================================================
const { hasFirebaseEnv, initFirebase, buildHeaders, respond, HttpError, verifyCaller, isAdminDoc, FieldValue } = require("./lib/server-base");
const { getStorage } = require("firebase-admin/storage");

const ANONIMO = "Conta excluída";
const RECENTE = 10 * 60; // segundos

// Um documento com o id do próprio aluno.
const POR_ID = ["users_private", "journey_progress", "fred_progress", "plans", "duel_players", "duel_seen", "game_players", "fr_recomeco_2027", "aluno_vinculos", "aluno_aulas", "aluno_avisos", "push_tokens", "xmas_participants"];
// Vários documentos com o aluno num campo.
const POR_CAMPO = [
  ["history", "userId"], ["sessions", "userId"], ["access_log", "userId"], ["messages", "senderId"], ["messages", "receiverId"],
  ["game_invites", "to"], ["game_invites", "fromUid"], ["game_answers", "uid"], ["insta_posts", "uid"], ["xmas_stories", "uid"], ["xmas_participants", "uid"],
];

const apagarTodos = async (db, docs) => {
  for (let i = 0; i < docs.length; i += 400) {
    const lote = db.batch();
    docs.slice(i, i + 400).forEach((d) => lote.delete(d.ref));
    await lote.commit();
  }
  return docs.length;
};

const excluir = async ({ db, auth, bucket, uid }) => {
  const userRef = db.collection("users").doc(uid);
  const user = (await userRef.get()).data() || {};

  for (const [col, campo] of POR_CAMPO) await apagarTodos(db, (await db.collection(col).where(campo, "==", uid).get()).docs);
  await apagarTodos(db, (await userRef.collection("fred_chats").get()).docs);

  // Registros compartilhados: sai a identidade, fica o placar dos outros.
  const duelos = (await db.collection("duels").where("players", "array-contains", uid).get()).docs;
  await Promise.all(duelos.map((d) => (d.data().info?.[uid]
    ? d.ref.update({ [`info.${uid}.username`]: "", [`info.${uid}.name`]: ANONIMO, [`info.${uid}.photo`]: null }) : null)));
  for (const campo of ["participantIds", "pendingInvites"]) {
    const ligas = (await db.collection("challenges").where(campo, "array-contains", uid).get()).docs;
    await Promise.all(ligas.map((d) => d.ref.update({
      [campo]: FieldValue.arrayRemove(uid), [`participantStats.${uid}`]: FieldValue.delete(), [`info.${uid}`]: FieldValue.delete(),
    })));
  }
  const podios = (await db.collection("ranking_snapshots").get()).docs;
  await Promise.all(podios.map((d) => {
    const dados = d.data(), campo = Object.keys(dados).find((k) => Array.isArray(dados[k]) && dados[k].some((e) => e && e.userId === uid));
    return campo ? d.ref.update({ [campo]: dados[campo].map((e) => (e && e.userId === uid ? { ...e, username: "", fullName: ANONIMO, profilePhoto: null } : e)) }) : null;
  }));
  // Colegas que seguem ou bloquearam.
  for (const campo of ["followers", "following", "followRequests"]) {
    const quem = (await db.collection("users").where(`gamification.${campo}`, "array-contains", uid).get()).docs;
    await Promise.all(quem.map((d) => d.ref.update({ [`gamification.${campo}`]: FieldValue.arrayRemove(uid) })));
  }
  const bloqueios = (await db.collection("users_private").where("bloqueados", "array-contains", uid).get()).docs;
  await Promise.all(bloqueios.map((d) => d.ref.update({ bloqueados: FieldValue.arrayRemove(uid) })));

  if (bucket) await bucket.deleteFiles({ prefix: `profile_photos/${uid}_` });
  await Promise.all(POR_ID.map((c) => db.collection(c).doc(uid).delete()));
  if (user.username) {
    const nome = db.collection("usernames").doc(user.username), s = await nome.get();
    if (s.exists && s.data().uid === uid) await nome.delete();
  }
  await userRef.delete();
  try { await auth.deleteUser(uid); } catch (e) { if (e?.code !== "auth/user-not-found") throw e; }
};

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
    const quem = await verifyCaller(auth, event);
    if (body.confirmacao !== "EXCLUIR") throw new HttpError(400, "Escreva EXCLUIR para confirmar.");
    if (Date.now() / 1000 - (quem.auth_time || 0) > RECENTE) throw new HttpError(401, "Digite sua senha de novo para confirmar.");
    const perfil = await db.collection("users").doc(quem.uid).get();
    if (perfil.exists && isAdminDoc(perfil.data())) throw new HttpError(400, "A conta de administrador não pode ser excluída pelo app.");
    const nomeDoBucket = process.env.VITE_FIREBASE_STORAGE_BUCKET || `${process.env.FIREBASE_PROJECT_ID}.firebasestorage.app`;
    await excluir({ db, auth, bucket: getStorage().bucket(nomeDoBucket), uid: quem.uid });
    console.log("[excluir-conta] conta excluída a pedido do dono");
    return reply(200, { ok: true });
  } catch (e) {
    if (e instanceof HttpError) return reply(e.status, { error: e.message });
    console.error("[excluir-conta]", e);
    return reply(500, { error: "Não consegui excluir tudo agora. Tente de novo: o que já saiu continua excluído." });
  }
};
exports._internals = { excluir, POR_ID, POR_CAMPO };
