// ============================================================
// FREEDOMAPP — Function: account
// ------------------------------------------------------------
// Tudo o que mexe na conta do aluno e que, até dez/2026, o próprio
// navegador gravava direto no banco. Como o navegador está nas mãos
// do aluno, qualquer um com o DevTools aberto conseguia mudar o
// próprio XP, o saldo de Freedom Coins, a ofensiva e até o cadastro
// de OUTROS alunos. Agora o navegador só PEDE, e o servidor confere
// e grava. As regras do Firestore passam a recusar essas escritas
// vindas do navegador.
//
// Ações sem login (com limite de tentativas):
//   login          entrar com @usuário e senha (o e-mail nunca sai daqui)
//   checkUsername  @usuário livre?
//   register       criar conta de aluno
// Ações com login:
//   checkin        ofensiva do dia
//   countActivity  +1 exercício na cota do dia (e confere a cota)
//   countChat      +1 pergunta ao Fred no dia
//   buyExtraDaily  pacote de +8 exercícios por FR$ 10
//   payRetake      reteste do nivelamento por FR$ 10
//   savePlacement  resultado do nivelamento
//   updateProfile  nome, foto, @usuário, e-mail, idade, gênero, guia
//   follow         pedir para seguir, aceitar, recusar, deixar de seguir
//   league         criar desafio entre colegas, aceitar ou recusar convite
// ============================================================

const {
  hasFirebaseEnv, initFirebase, FieldValue, buildHeaders, respond, HttpError,
  requireUser, isAdminDoc, isApproved, clientIp, rateLimit, todayKey,
} = require("./lib/server-base");

const DAILY_LIMIT = 10;         // igual a dailyLimit.ts (era 8 até 30/12/2026)
const EXTRA_DAILY_COST = 10;    // igual a dailyLimit.ts
const RETAKE_COST = 10;         // igual a PLACEMENT_RETAKE_COST em api.ts
const LEVELS = ["A1", "A2", "B1", "B2", "C1"];
const SKILLS = ["grammar", "reading", "listening", "writing"];
const GUIDES = ["Fred", "Frida"];
const RESERVED = new Set(["admin", "@admin", "@tester", "@freedom", "@fred", "@frida"]);
const MIN_PASSWORD = 8;
const MIN = 60 * 1000;

// Campos que ficam fora do documento público do aluno (users/{uid}),
// que outros alunos conseguem ler para montar ranking e perfis.
// Ficam em users_private/{uid}: só o dono e o admin leem.
const PRIVATE_FIELDS = ["email", "age", "gender", "notifications", "blockReason"];

const INITIAL_GAMIFICATION = {
  xp: 0, frBalance: 0, streak: 1, lastLoginDate: todayKey(), dailyXpEarned: 0,
  lastXpGainDate: null, dailyActivitiesCount: 0, lastActivityDate: null,
  isPro: false, dailyChatCount: 0, lastChatDate: null, followers: [],
  following: [], followRequests: [], totalActivities: 0,
  weeklyXp: 0, monthlyXp: 0, yearlyXp: 0, weeklyActivities: 0, monthlyActivities: 0,
  lastWeekKey: null, lastMonthKey: null, lastYearKey: null, weeklyBadge: null,
  placementResults: {}, extraDailyAllowance: 0, extraDailyDate: null,
};

// ── Validação ─────────────────────────────────────────────────
const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const normUsername = (v) => {
  let u = String(v || "").toLowerCase().replace(/\s/g, "");
  if (u === "@admin") u = "admin";
  return u.slice(0, 40);
};
const validUsername = (u) => /^@[a-z0-9._-]{2,30}$/.test(u) && !RESERVED.has(u);
// Nascimento (AAAA-MM-DD), como a tela manda, ou a idade das contas antigas.
// Antes a data era cortada nos 3 primeiros caracteres e virava "200".
const nascimento = (v) => {
  const t = str(v, 10);
  if (!t) return "";
  if (/^\d{1,3}$/.test(t)) return t;
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(t) ? Date.parse(`${t}T12:00:00Z`) : NaN;
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== t || ms > Date.now() || t < "1900") throw new HttpError(400, "Data de nascimento inválida.");
  return t;
};
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 120;
const validPhoto = (p) => p === null || (typeof p === "string" && p.length <= 800 && p.startsWith("https://firebasestorage.googleapis.com/"));
const dayDiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

const findByUsername = async (db, u) => {
  const tries = [u];
  if (u !== "admin" && !u.startsWith("@")) tries.push("@" + u);
  for (const t of tries) {
    const snap = await db.collection("users").where("username", "==", t).limit(1).get();
    if (!snap.empty) return snap.docs[0];
  }
  return null;
};

const usernameTaken = async (db, u) => {
  if (RESERVED.has(u)) return true;
  const [q, reg] = await Promise.all([
    db.collection("users").where("username", "==", u).limit(1).get(),
    db.collection("usernames").doc(u).get(),
  ]);
  return !q.empty || reg.exists;
};

// E-mail do aluno: no documento privado (contas novas e migradas) ou,
// enquanto a migração não roda, ainda no documento público.
const emailOf = async (db, userDoc) => {
  const priv = await db.collection("users_private").doc(userDoc.id).get();
  return (priv.exists && priv.data().email) || userDoc.data().email || "";
};

// Confere a senha no Firebase Auth sem revelar nada ao navegador.
const checkPassword = async (email, password) => {
  const key = process.env.FIREBASE_WEB_API_KEY || process.env.VITE_FIREBASE_API_KEY;
  if (!key) throw new HttpError(500, "Configuração de servidor incompleta.");
  let res;
  try {
    res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${key}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Referer: "https://freedom.app.br/" },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    });
  } catch {
    throw new HttpError(503, "Não consegui conferir sua senha agora. Tente de novo em instantes.");
  }
  if (res.ok) return { ok: true, uid: (await res.json()).localId };
  const msg = ((await res.json().catch(() => ({})))?.error?.message) || "";
  if (msg.startsWith("USER_DISABLED")) throw new HttpError(403, "Seu acesso à plataforma está suspenso. Fale com a secretaria da Freedom.");
  if (msg.startsWith("TOO_MANY_ATTEMPTS")) throw new HttpError(429, "Muitas tentativas nesta conta. Espere alguns minutos ou use Esqueci minha senha.");
  if (/INVALID|EMAIL_NOT_FOUND|MISSING_PASSWORD/.test(msg)) return { ok: false };
  console.error("account.login: resposta inesperada do Auth:", msg);
  throw new HttpError(503, "Não consegui conferir sua senha agora. Tente de novo em instantes.");
};

// ══════════════════════════ AÇÕES SEM LOGIN ══════════════════════════

const login = async ({ db, auth, body, event }) => {
  const u = normUsername(body.username);
  const password = typeof body.password === "string" ? body.password : "";
  if (!u || !password || password.length > 200) throw new HttpError(400, "Informe seu usuário e sua senha.");

  // Dois limites: por @usuário (protege a conta de quem tenta adivinhar
  // a senha) e por aparelho/rede (protege contra quem tenta várias contas).
  const porConta = rateLimit(db, `login-user:${u}`, 6, 15 * MIN);
  const porRede = rateLimit(db, `login-ip:${clientIp(event)}`, 30, 15 * MIN);
  await porConta.check();
  await porRede.check();

  const falhou = async () => {
    await Promise.all([porConta.hit(), porRede.hit()]);
    // Mesma mensagem para usuário inexistente e senha errada: assim
    // ninguém descobre quais @usuários existem testando.
    throw new HttpError(401, "Usuário ou senha incorretos.");
  };

  const found = await findByUsername(db, u);
  if (!found) return falhou();
  const email = await emailOf(db, found);
  if (!email) return falhou();
  const check = await checkPassword(email, password);
  if (!check.ok || check.uid !== found.id) return falhou();

  await porConta.reset();
  return { token: await auth.createCustomToken(found.id) };
};

const checkUsername = async ({ db, body, event }) => {
  const porRede = rateLimit(db, `username-ip:${clientIp(event)}`, 60, 10 * MIN);
  await porRede.check();
  await porRede.hit();
  const u = normUsername(body.username);
  if (!validUsername(u)) return { available: false, invalid: true };
  return { available: !(await usernameTaken(db, u)) };
};

const register = async ({ db, auth, body, event }) => {
  const porRede = rateLimit(db, `register-ip:${clientIp(event)}`, 6, 60 * MIN);
  await porRede.check();

  const username = normUsername(body.username);
  const fullName = str(body.fullName, 80);
  const age = nascimento(body.age);
  const gender = str(body.gender, 30);
  const email = str(body.email, 120).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";

  if (!validUsername(username)) throw new HttpError(400, "O nome de usuário deve começar com @ e usar só letras, números, ponto, hífen ou sublinhado (3 a 31 caracteres).");
  if (fullName.length < 2) throw new HttpError(400, "Informe seu nome completo.");
  if (!validEmail(email)) throw new HttpError(400, "E-mail inválido.");
  if (password.length < MIN_PASSWORD || password.length > 128) throw new HttpError(400, `A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`);
  if (await usernameTaken(db, username)) throw new HttpError(409, "Este nome de usuário já está em utilização.");

  await porRede.hit();
  let record;
  try {
    record = await auth.createUser({ email, password, displayName: fullName });
  } catch (e) {
    if (e?.code === "auth/email-already-exists") throw new HttpError(409, "Já existe uma conta vinculada a este e-mail.");
    if (e?.code === "auth/invalid-password") throw new HttpError(400, `A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`);
    if (e?.code === "auth/invalid-email") throw new HttpError(400, "E-mail inválido.");
    throw e;
  }
  const uid = record.uid;
  const now = Date.now();
  const batch = db.batch();
  batch.set(db.collection("users").doc(uid), {
    userId: uid, username, userName: fullName.split(" ")[0] || username.replace("@", ""), fullName,
    guide: "Fred", gamification: { ...INITIAL_GAMIFICATION, lastLoginDate: todayKey() },
    // Conta nova nasce SEM acesso: o aluno pede e o admin aprova.
    accessStatus: "new", createdAt: now,
  });
  batch.set(db.collection("users_private").doc(uid), { email, age, gender, notifications: [], updatedAt: now });
  batch.set(db.collection("usernames").doc(username), { uid, at: now });
  await batch.commit();
  return { token: await auth.createCustomToken(uid) };
};

// ══════════════════════════ AÇÕES COM LOGIN ══════════════════════════

const checkin = async ({ db, me }) =>
  db.runTransaction(async (tx) => {
    const snap = await tx.get(me.ref);
    const g = snap.data().gamification || {};
    const today = todayKey();
    if (g.lastLoginDate === today) return { streak: g.streak || 1, lastLoginDate: today };
    const streak = g.lastLoginDate && dayDiff(g.lastLoginDate, today) === 1 ? (g.streak || 0) + 1 : 1;
    tx.update(me.ref, { "gamification.streak": streak, "gamification.lastLoginDate": today });
    return { streak, lastLoginDate: today };
  });

const countActivity = async ({ db, me }) =>
  db.runTransaction(async (tx) => {
    const snap = await tx.get(me.ref);
    const u = snap.data();
    const g = u.gamification || {};
    const today = todayKey();
    const used = g.lastActivityDate === today ? (g.dailyActivitiesCount || 0) : 0;
    const allowance = DAILY_LIMIT + (g.extraDailyDate === today ? (g.extraDailyAllowance || 0) : 0);
    if (!g.isPro && !isAdminDoc(u) && used >= allowance) {
      throw new HttpError(429, "Você já usou os exercícios de hoje. Volte amanhã ou compre o pacote extra.");
    }
    tx.update(me.ref, { "gamification.dailyActivitiesCount": used + 1, "gamification.lastActivityDate": today });
    return { count: used + 1, lastActivityDate: today };
  });

const countChat = async ({ db, me }) =>
  db.runTransaction(async (tx) => {
    const snap = await tx.get(me.ref);
    const g = snap.data().gamification || {};
    const today = todayKey();
    const count = g.lastChatDate === today ? (g.dailyChatCount || 0) + 1 : 1;
    tx.update(me.ref, { "gamification.dailyChatCount": count, "gamification.lastChatDate": today });
    return { count };
  });

const charge = (tx, ref, g, cost, motivo) => {
  const balance = Number(g.frBalance) || 0;
  if (balance < cost) {
    throw new HttpError(402, `Saldo insuficiente: você tem FR$ ${balance.toFixed(2)} e ${motivo} custa FR$ ${cost.toFixed(2)}.`);
  }
  const newBalance = Math.round((balance - cost) * 100) / 100;
  tx.update(ref, { "gamification.frBalance": newBalance });
  return newBalance;
};

const buyExtraDaily = async ({ db, me }) =>
  db.runTransaction(async (tx) => {
    const snap = await tx.get(me.ref);
    const g = snap.data().gamification || {};
    const today = todayKey();
    const newBalance = charge(tx, me.ref, g, EXTRA_DAILY_COST, "o pacote");
    const extraDailyAllowance = (g.extraDailyDate === today ? (g.extraDailyAllowance || 0) : 0) + DAILY_LIMIT;
    tx.update(me.ref, { "gamification.extraDailyAllowance": extraDailyAllowance, "gamification.extraDailyDate": today });
    return { newBalance, extraDailyAllowance, extraDailyDate: today };
  });

const payRetake = async ({ db, me, body }) => {
  if (!SKILLS.includes(body.skill)) throw new HttpError(400, "Habilidade inválida.");
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(me.ref);
    const newBalance = charge(tx, me.ref, snap.data().gamification || {}, RETAKE_COST, "o reteste");
    return { newBalance };
  });
};

const savePlacement = async ({ db, me, body }) => {
  if (body.level !== undefined) {
    if (!LEVELS.includes(body.level)) throw new HttpError(400, "Nível inválido.");
    await me.ref.update({ "gamification.lastPlacementLevel": body.level, "gamification.lastPlacementDate": Date.now() });
    return { ok: true };
  }
  const r = body.result || {};
  if (!SKILLS.includes(body.skill) || !LEVELS.includes(r.level)) throw new HttpError(400, "Resultado inválido.");
  const result = {
    skill: body.skill, level: r.level,
    score: Math.max(0, Math.min(100, Number(r.score) || 0)),
    completedAt: Date.now(),
  };
  if (LEVELS.includes(r.resumeFromLevel)) result.resumeFromLevel = r.resumeFromLevel;
  if (Number.isInteger(r.variationUsed)) result.variationUsed = r.variationUsed;
  await me.ref.update({ [`gamification.placementResults.${body.skill}`]: result });
  return { result };
};

const updateProfile = async ({ db, auth, me, body }) => {
  const pub = {};
  const priv = {};
  if (body.fullName !== undefined) { const v = str(body.fullName, 80); if (v.length < 2) throw new HttpError(400, "Informe seu nome completo."); pub.fullName = v; }
  if (body.userName !== undefined) { const v = str(body.userName, 40); if (!v) throw new HttpError(400, "Informe como quer ser chamado."); pub.userName = v; }
  if (body.profilePhoto !== undefined) { if (!validPhoto(body.profilePhoto)) throw new HttpError(400, "Foto inválida."); pub.profilePhoto = body.profilePhoto; }
  if (body.guide !== undefined) { if (!GUIDES.includes(body.guide)) throw new HttpError(400, "Guia inválido."); pub.guide = body.guide; }
  if (body.age !== undefined) priv.age = nascimento(body.age);
  if (body.gender !== undefined) priv.gender = str(body.gender, 30);

  if (body.username !== undefined) {
    const u = normUsername(body.username);
    if (u !== me.user.username) {
      if (isAdminDoc(me.user)) throw new HttpError(400, "O usuário do administrador não muda por aqui.");
      if (!validUsername(u)) throw new HttpError(400, "O nome de usuário deve começar com @ e usar só letras, números, ponto, hífen ou sublinhado.");
      if (await usernameTaken(db, u)) throw new HttpError(409, "Este nome de usuário já está em utilização.");
      pub.username = u;
    }
  }
  if (body.email !== undefined) {
    const e = str(body.email, 120).toLowerCase();
    const atual = (await auth.getUser(me.uid)).email || "";
    if (e !== atual) {
      if (!validEmail(e)) throw new HttpError(400, "E-mail inválido.");
      try { await auth.updateUser(me.uid, { email: e }); }
      catch (err) {
        if (err?.code === "auth/email-already-exists") throw new HttpError(409, "Este e-mail já está em outra conta.");
        throw err;
      }
      priv.email = e;
    }
  }

  const batch = db.batch();
  // O que é privado sai do documento público (contas antigas ainda têm lá).
  const pubUpdate = { ...pub };
  for (const f of ["email", "age", "gender"]) if (priv[f] !== undefined) pubUpdate[f] = FieldValue.delete();
  if (Object.keys(pubUpdate).length) batch.update(me.ref, pubUpdate);
  if (Object.keys(priv).length) batch.set(db.collection("users_private").doc(me.uid), { ...priv, updatedAt: Date.now() }, { merge: true });
  if (pub.username) {
    batch.set(db.collection("usernames").doc(pub.username), { uid: me.uid, at: Date.now() });
    if (me.user.username) batch.delete(db.collection("usernames").doc(me.user.username));
  }
  await batch.commit();
  return { ok: true, username: pub.username || me.user.username };
};

const follow = async ({ db, me, body }) => {
  const op = body.op;
  const targetId = typeof body.targetId === "string" ? body.targetId : "";
  if (!targetId || targetId === me.uid) throw new HttpError(400, "Colega inválido.");
  const targetRef = db.collection("users").doc(targetId);
  const target = await targetRef.get();
  if (!target.exists || !isApproved(target.data())) throw new HttpError(404, "Colega não encontrado.");
  const add = FieldValue.arrayUnion;
  const rem = FieldValue.arrayRemove;
  const batch = db.batch();
  if (op === "request") {
    if ((target.data().gamification?.followers || []).includes(me.uid)) return { ok: true };
    batch.update(targetRef, { "gamification.followRequests": add(me.uid) });
  } else if (op === "accept" || op === "reject") {
    // targetId = quem pediu para me seguir. Só vale se o pedido existe.
    if (!(me.user.gamification?.followRequests || []).includes(targetId)) throw new HttpError(404, "Pedido não encontrado.");
    batch.update(me.ref, { "gamification.followRequests": rem(targetId), ...(op === "accept" ? { "gamification.followers": add(targetId) } : {}) });
    if (op === "accept") batch.update(targetRef, { "gamification.following": add(me.uid) });
  } else if (op === "unfollow") {
    batch.update(me.ref, { "gamification.following": rem(targetId) });
    batch.update(targetRef, { "gamification.followers": rem(me.uid) });
  } else {
    throw new HttpError(400, "Ação inválida.");
  }
  await batch.commit();
  return { ok: true };
};

// Nome e foto que a Liga mostra (convite, ranking). Os colegas não leem
// mais a coleção users pelo navegador (segurança de 28/12), então a liga
// guarda junto o mínimo público de cada participante: @, primeiro nome e foto.
const perfilDaLiga = (u) => ({
  username: str(u.username, 40) || "@aluno",
  name: str(u.userName || String(u.fullName || "").split(" ")[0], 40),
  photo: validPhoto(u.profilePhoto) ? u.profilePhoto : null,
});

const league = async ({ db, me, body }) => {
  const c = body.challenge || {};
  const id = str(c.id, 60);
  if (!/^[a-zA-Z0-9-]{8,60}$/.test(id)) throw new HttpError(400, "Desafio inválido.");
  const ref = db.collection("challenges").doc(id);
  // Perfis dos convidados (lidos fora da transação: é só exibição).
  const pedidos = Array.isArray(c.pendingInvites) ? [...new Set(c.pendingInvites.filter((x) => typeof x === "string" && x && x !== me.uid))].slice(0, 30) : [];
  const perfis = {};
  if (!(await ref.get()).exists && pedidos.length) {
    const snaps = await Promise.all(pedidos.map((uid) => db.collection("users").doc(uid).get()));
    snaps.forEach((sn, i) => { if (sn.exists) perfis[pedidos[i]] = perfilDaLiga(sn.data()); });
  }
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      // Criar: só os campos de configuração vêm do navegador. Datas,
      // participantes e placar nascem aqui.
      const durationDays = Math.round(Number(c.durationDays));
      if (!(durationDays >= 1 && durationDays <= 60)) throw new HttpError(400, "Duração inválida.");
      // Só entra convite para quem existe de verdade.
      const invites = pedidos.filter((uid) => perfis[uid]);
      const now = Date.now();
      const doc = {
        id, name: str(c.name, 60) || "Desafio", creatorId: me.uid, participantIds: [me.uid], pendingInvites: invites,
        startDate: now, endDate: now + durationDays * 86400000, durationDays,
        focus: str(c.focus, 60), rules: str(c.rules, 500), status: "active",
        participantStats: { [me.uid]: { xpGained: 0, activitiesDone: 0 } },
        info: { ...perfis, [me.uid]: perfilDaLiga(me.user) },
      };
      tx.set(ref, doc);
      return { challenge: doc };
    }
    // Responder a um convite: só quem foi convidado, e só entra/sai a própria pessoa.
    const cur = snap.data();
    if (!(cur.pendingInvites || []).includes(me.uid)) throw new HttpError(403, "Você não tem convite para este desafio.");
    const accept = Array.isArray(c.participantIds) && c.participantIds.includes(me.uid);
    const upd = { pendingInvites: FieldValue.arrayRemove(me.uid) };
    if (accept && cur.status === "active") {
      upd.participantIds = FieldValue.arrayUnion(me.uid);
      upd[`participantStats.${me.uid}`] = { xpGained: 0, activitiesDone: 0 };
      upd[`info.${me.uid}`] = perfilDaLiga(me.user);
    }
    tx.update(ref, upd);
    return { ok: true, accepted: accept };
  });
};

// ══════════════════════════ ROTEAMENTO ══════════════════════════

const PUBLIC = { login, checkUsername, register };
const PRIVATE = {
  checkin: { fn: checkin, approved: false },
  countActivity: { fn: countActivity },
  countChat: { fn: countChat },
  buyExtraDaily: { fn: buyExtraDaily },
  payRetake: { fn: payRetake },
  savePlacement: { fn: savePlacement },
  updateProfile: { fn: updateProfile, approved: false },
  follow: { fn: follow },
  league: { fn: league },
};

exports.handler = async (event) => {
  const headers = buildHeaders(event.headers.origin || "");
  const reply = respond(headers);
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  if (event.httpMethod !== "POST") return reply(405, { error: "Método não permitido" });
  if (!hasFirebaseEnv()) return reply(500, { error: "Configuração de servidor incompleta." });

  let body;
  try { body = JSON.parse(event.body || "{}"); } catch { return reply(400, { error: "JSON inválido." }); }
  if (!body || typeof body !== "object") return reply(400, { error: "Pedido inválido." });

  const { db, auth } = initFirebase();
  try {
    if (PUBLIC[body.action]) return reply(200, await PUBLIC[body.action]({ db, auth, body, event }));
    const entry = PRIVATE[body.action];
    if (!entry) return reply(400, { error: "Ação desconhecida." });
    const me = await requireUser(db, auth, event, { approved: entry.approved !== false });
    return reply(200, await entry.fn({ db, auth, body, event, me }));
  } catch (e) {
    if (e instanceof HttpError) return reply(e.status, { error: e.message });
    console.error(`account.${body.action}:`, e);
    return reply(500, { error: "Erro inesperado. Tente novamente." });
  }
};

exports._internals = { normUsername, validUsername, validEmail, validPhoto, dayDiff, PRIVATE_FIELDS };
