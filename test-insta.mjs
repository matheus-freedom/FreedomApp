// ============================================================
// Testes do card do dia para o Instagram (function insta-bonus e
// lib/insta-core). Roda com:  node test-insta.mjs
// Banco e Auth simulados (os mesmos do test-account).
//
// Regras (Matheus, 30/12/2026): meta de 3 exercícios libera o card;
// print aprovado rende 30% do XP e das moedas do dia, passando do teto
// diário; um bônus por semana; recusado libera a vaga.
// ============================================================
import { createRequire } from 'module';
const require = createRequire(import.meta.url);

let pass = 0, fail = 0;
const check = (nome, ok, extra = '') => { if (ok) { pass++; console.log('  ok  ', nome); } else { fail++; console.log('  FALHOU', nome, extra); } };

// ── FieldValue falso ───────────────────────────────────────────
const FV = {
  delete: () => ({ __op: 'delete' }),
  arrayUnion: (...v) => ({ __op: 'union', v }),
  arrayRemove: (...v) => ({ __op: 'remove', v }),
  increment: (n) => ({ __op: 'inc', n }),
};
const aplica = (atual, v) => {
  if (v && v.__op === 'union') return [...new Set([...(atual || []), ...v.v])];
  if (v && v.__op === 'remove') return (atual || []).filter((x) => !v.v.includes(x));
  if (v && v.__op === 'inc') return (atual || 0) + v.n;
  return v;
};
const setPath = (obj, path, v) => {
  const partes = path.split('.'); let alvo = obj;
  for (const p of partes.slice(0, -1)) alvo = (alvo[p] = alvo[p] && typeof alvo[p] === 'object' ? alvo[p] : {});
  const k = partes[partes.length - 1];
  if (v && v.__op === 'delete') delete alvo[k]; else alvo[k] = aplica(alvo[k], v);
};

// ── Firestore falso ────────────────────────────────────────────
const makeDb = (seed = {}) => {
  const data = JSON.parse(JSON.stringify(seed));
  const col = (n) => (data[n] = data[n] || {});
  const ref = (n, id) => ({
    id, _n: n,
    async get() { const v = col(n)[id]; return { exists: v !== undefined, id, ref: ref(n, id), data: () => (v === undefined ? undefined : JSON.parse(JSON.stringify(v))) }; },
    async set(v, o) { const base = o && o.merge ? JSON.parse(JSON.stringify(col(n)[id] || {})) : {}; for (const [k, x] of Object.entries(v)) setPath(base, k, x); col(n)[id] = base; },
    async update(v) { if (col(n)[id] === undefined) throw new Error('NOT_FOUND ' + n + '/' + id); const base = JSON.parse(JSON.stringify(col(n)[id])); for (const [k, x] of Object.entries(v)) setPath(base, k, x); col(n)[id] = base; },
    async delete() { delete col(n)[id]; },
  });
  const query = (n, filtros = [], lim = Infinity) => ({
    where: (c, op, v) => query(n, [...filtros, [c, op, v]], lim),
    limit: (l) => query(n, filtros, l),
    async get() {
      const docs = Object.entries(col(n)).filter(([, d]) => filtros.every(([c, , v]) => d[c] === v)).slice(0, lim)
        .map(([id, d]) => ({ id, ref: ref(n, id), data: () => JSON.parse(JSON.stringify(d)) }));
      return { empty: docs.length === 0, docs, size: docs.length };
    },
  });
  return {
    _data: data,
    collection: (n) => ({ doc: (id) => ref(n, id), ...query(n) }),
    async runTransaction(fn) {
      const ops = [];
      const r = await fn({ get: (x) => x.get(), set: (x, v, o) => ops.push(() => x.set(v, o)), update: (x, v) => ops.push(() => x.update(v)) });
      for (const op of ops) await op();
      return r;
    },
    batch() {
      const ops = [];
      return { set: (x, v, o) => ops.push(() => x.set(v, o)), update: (x, v) => ops.push(() => x.update(v)), delete: (x) => ops.push(() => x.delete()), async commit() { for (const op of ops) await op(); } };
    },
  };
};

// ── Auth falso ─────────────────────────────────────────────────
const makeAuth = () => {
  const users = { u1: { email: 'ana@ex.com' }, u2: { email: 'bia@ex.com' }, adm: { email: 'adm@ex.com' } };
  let n = 0;
  return {
    users,
    async verifyIdToken(t) { if (!t.startsWith('tok-')) throw new Error('inválido'); return { uid: t.slice(4) }; },
    async createCustomToken(uid) { return 'custom-' + uid; },
    async createUser({ email }) { if (Object.values(users).some((u) => u.email === email)) { const e = new Error('x'); e.code = 'auth/email-already-exists'; throw e; } const uid = 'novo' + (++n); users[uid] = { email }; return { uid }; },
    async getUser(uid) { return users[uid]; },
    async updateUser(uid, v) { if (v.email && Object.values(users).some((u) => u.email === v.email)) { const e = new Error('x'); e.code = 'auth/email-already-exists'; throw e; } Object.assign(users[uid], v); },
  };
};

// ── Liga a function aos falsos ─────────────────────────────────
process.env.FIREBASE_PROJECT_ID = 'p'; process.env.FIREBASE_CLIENT_EMAIL = 'e'; process.env.FIREBASE_PRIVATE_KEY = 'k';
const base = require('./netlify/functions/lib/server-base.js');
let DB, AUTH;
base.initFirebase = () => ({ db: DB, auth: AUTH });
base.FieldValue = FV;
const { handler } = require('./netlify/functions/insta-bonus.js');
const core = require('./netlify/functions/lib/insta-core.js');

const AGORA = Date.now();
const HOJE = core.dayOf(AGORA);
const ONTEM = core.dayOf(AGORA - 86400000);
const IMG = 'data:image/jpeg;base64,' + 'A'.repeat(2000);

const reg = (uid, n, extra = {}) => Array.from({ length: n }, (_, i) => ({ id: `${uid}_h${i}`, userId: uid, date: AGORA - i * 60000, type: 'quiz', xpGained: 100, frGained: 1, ...extra }));
const seed = () => {
  const history = {};
  // Ana: 3 exercícios hoje (300 XP, FR$ 3) + um duelo (50 XP, FR$ 0,50)
  for (const r of [...reg('u1', 3), { id: 'u1_duel', userId: 'u1', date: AGORA - 5000, type: 'duel', xpGained: 50, frGained: 0.5 }]) history[r.id] = r;
  // Bia: 10 exercícios hoje (1.000 XP, FR$ 10, bateu o teto)
  for (const r of reg('u2', 10)) history[r.id] = r;
  // Caio: só 2 exercícios hoje
  for (const r of reg('u3', 2)) history[r.id] = r;
  return {
    users: {
      u1: { userId: 'u1', username: '@ana', fullName: 'Ana Souza', gamification: { xp: 5000, frBalance: 20, dailyXpEarned: 350, lastXpGainDate: HOJE } },
      u2: { userId: 'u2', username: '@bia', fullName: 'Bia Lima', gamification: { xp: 9000, frBalance: 40, dailyXpEarned: 1000, dailyFrEarned: 10, lastXpGainDate: HOJE } },
      u3: { userId: 'u3', username: '@caio', fullName: 'Caio', gamification: { xp: 100, frBalance: 2 } },
      adm: { userId: 'adm', username: 'admin', fullName: 'Admin', gamification: {} },
    },
    history,
  };
};

const call = async (action, payload = {}, uid = null) => {
  const headers = { origin: 'https://freedom.app.br' };
  if (uid) headers.authorization = `Bearer tok-${uid}`;
  const r = await handler({ httpMethod: 'POST', headers, body: JSON.stringify({ action, ...payload }) });
  return { status: r.statusCode, body: JSON.parse(r.body) };
};

console.log('\n== Regras (lib/insta-core) ==');
{
  const s = core.summarizeDay(Object.values(seed().history).filter(r => r.userId === 'u1'), HOJE);
  check('Resumo do dia soma exercícios e duelo', s.exercises === 3 && s.xp === 350 && s.fr === 3.5, JSON.stringify(s));
  const b = core.bonusOf(s);
  check('Bônus é 30% (105 XP e FR$ 1,05)', b.xp === 105 && b.fr === 1.05, JSON.stringify(b));
  check('Registro de bônus não entra no resumo', core.summarizeDay([{ type: 'bonus', date: AGORA, xpGained: 999, frGained: 9 }], HOJE).xp === 0);
  check('Hoje e ontem são dias aceitos', core.allowedDays(AGORA).join() === [HOJE, ONTEM].join());
  check('Imagem grande demais é recusada', !core.validImage('data:image/jpeg;base64,' + 'A'.repeat(core.MAX_IMAGE_CHARS)));
}

console.log('\n== Aluno ==');
DB = makeDb(seed()); AUTH = makeAuth();
{
  let r = await call('status', {}, 'u1');
  check('status: resumo de hoje com 3 exercícios', r.status === 200 && r.body.today.exercises === 3 && r.body.rules.min === 3 && r.body.rules.full === 10, JSON.stringify(r.body));
  check('status: sem envio nesta semana', r.body.weekPost === null);

  r = await call('submit', { image: IMG, day: HOJE }, 'u3');
  check('Com 2 exercícios não dá para enviar', r.status === 400 && /3 exercícios/.test(r.body.error), JSON.stringify(r.body));

  r = await call('submit', { image: 'oi', day: HOJE }, 'u1');
  check('Arquivo que não é imagem é recusado', r.status === 400);

  r = await call('submit', { image: IMG, day: '2020-01-01' }, 'u1');
  check('Dia fora do prazo é recusado', r.status === 400 && /prazo/.test(r.body.error));

  r = await call('submit', { image: IMG, day: HOJE }, 'u1');
  check('Ana envia o print: fica pendente com bônus de 105 XP e FR$ 1,05', r.status === 200 && r.body.post.status === 'pending' && r.body.post.bonusXp === 105 && r.body.post.bonusFr === 1.05, JSON.stringify(r.body));
  check('A imagem não volta para o aluno', r.body.post.image === undefined);

  r = await call('submit', { image: IMG, day: HOJE }, 'u1');
  check('Segundo envio na mesma semana é recusado', r.status === 409);

  r = await call('status', {}, 'u1');
  check('status mostra o envio pendente da semana', r.body.weekPost && r.body.weekPost.status === 'pending');

  r = await call('submit', { image: IMG, day: HOJE }, 'u2');
  check('Bia (10 exercícios) ganha mais: 300 XP e FR$ 3', r.status === 200 && r.body.post.bonusXp === 300 && r.body.post.bonusFr === 3, JSON.stringify(r.body));
}

console.log('\n== Admin ==');
{
  let r = await call('adminList', { status: 'pending' }, 'u1');
  check('Aluno não abre a lista do admin', r.status === 403);
  r = await call('adminList', { status: 'pending' }, 'adm');
  check('Admin vê os 2 envios pendentes, sem a imagem', r.status === 200 && r.body.posts.length === 2 && r.body.posts.every(p => p.image === undefined), JSON.stringify(r.body).slice(0, 200));
  const bia = r.body.posts.find(p => p.uid === 'u2');
  const ana = r.body.posts.find(p => p.uid === 'u1');
  r = await call('adminImage', { id: bia.id }, 'adm');
  check('Admin abre a imagem do print', r.status === 200 && r.body.image === IMG);

  r = await call('adminDecide', { id: bia.id, approve: true }, 'adm');
  check('Aprovar o envio da Bia', r.status === 200 && r.body.status === 'approved');
  const g = DB._data.users.u2.gamification;
  check('Bônus passa do teto: XP 9.000 → 9.300 e FR$ 40 → 43', g.xp === 9300 && g.frBalance === 43, JSON.stringify(g));
  check('O contador do teto diário não muda (bônus fica fora dele)', g.dailyXpEarned === 1000 && g.dailyFrEarned === 10);
  check('Bônus entra no XP da semana e do mês (ranking)', g.weeklyXp === 300 && g.monthlyXp === 300, JSON.stringify(g));
  const hist = DB._data.history[`bonus_${bia.id}`];
  check('Histórico ganha o registro do bônus (Hall da Fama)', hist && hist.type === 'bonus' && hist.xpGained === 300 && hist.frGained === 3);
  const recado = (DB._data.users_private?.u2?.notifications || [])[0];
  check('Bia recebe o recado da aprovação', recado && /aprovado/.test(recado.message) && recado.read === false, JSON.stringify(recado));

  r = await call('adminDecide', { id: bia.id, approve: true }, 'adm');
  check('Não dá para aprovar duas vezes', r.status === 409 && DB._data.users.u2.gamification.xp === 9300);

  r = await call('adminDecide', { id: ana.id, approve: false, reason: 'A marcação @instafreedom_ não aparece no print' }, 'adm');
  check('Recusar o envio da Ana', r.status === 200 && r.body.status === 'rejected');
  check('Recusa não mexe no XP', DB._data.users.u1.gamification.xp === 5000);
  const recadoAna = (DB._data.users_private?.u1?.notifications || [])[0];
  check('Ana recebe o recado com o motivo', recadoAna && /marcação/.test(recadoAna.message));
  check('Motivo sem ponto final ganha o ponto antes da frase seguinte', recadoAna && /aparece no print\. Você pode/.test(recadoAna.message), recadoAna && recadoAna.message);

  r = await call('submit', { image: IMG, day: HOJE }, 'u1');
  check('Recusado libera a vaga: Ana envia outro print na mesma semana', r.status === 200 && r.body.post.status === 'pending');

  r = await call('submit', { image: IMG, day: HOJE }, 'u2');
  check('Bia já tem o bônus aprovado da semana: novo envio recusado', r.status === 409);
}

console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} passaram, ${fail} falharam\n`);
process.exit(fail === 0 ? 0 : 1);
