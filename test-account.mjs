// Testes da function account (segurança, dez/2026). Rode com: node test-account.mjs
// Não toca no Firebase de verdade: banco, Auth e a conferência de senha
// são simulados. Confere que o servidor recusa o que o navegador não
// deve conseguir (XP de graça, saldo negativo, mexer no perfil alheio,
// adivinhar senha sem limite) e aceita o uso normal.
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
process.env.FIREBASE_PROJECT_ID = 'p'; process.env.FIREBASE_CLIENT_EMAIL = 'e'; process.env.FIREBASE_PRIVATE_KEY = 'k'; process.env.FIREBASE_WEB_API_KEY = 'api';
const base = require('./netlify/functions/lib/server-base.js');
let DB, AUTH;
base.initFirebase = () => ({ db: DB, auth: AUTH });
base.FieldValue = FV;
const { handler } = require('./netlify/functions/account.js');

// Senhas "certas" para a conferência simulada do Firebase Auth.
const SENHAS = { 'ana@ex.com': ['senha-da-ana', 'u1'], 'bia@ex.com': ['senha-da-bia', 'u2'] };
globalThis.fetch = async (url, opts) => {
  const { email, password } = JSON.parse(opts.body);
  const s = SENHAS[email];
  if (s && s[0] === password) return { ok: true, json: async () => ({ localId: s[1] }) };
  return { ok: false, json: async () => ({ error: { message: 'INVALID_LOGIN_CREDENTIALS' } }) };
};

const hoje = new Date().toISOString().slice(0, 10);
const g0 = (extra = {}) => ({ xp: 100, frBalance: 25, streak: 3, lastLoginDate: null, dailyActivitiesCount: 0, lastActivityDate: null, followers: [], following: [], followRequests: [], ...extra });
const seed = () => ({
  users: {
    u1: { userId: 'u1', username: '@ana', fullName: 'Ana Souza', userName: 'Ana', email: 'ana@ex.com', age: '30', gender: 'Feminino', guide: 'Fred', gamification: g0() },
    u2: { userId: 'u2', username: '@bia', fullName: 'Bia Lima', userName: 'Bia', guide: 'Fred', gamification: g0({ frBalance: 3 }) },
    nv: { userId: 'nv', username: '@novo', fullName: 'Novo', accessStatus: 'new', gamification: g0() },
    adm: { userId: 'adm', username: 'admin', fullName: 'Admin', gamification: g0() },
  },
  users_private: { u2: { email: 'bia@ex.com', age: '25', gender: 'Feminino' } },
});

let ipN = 0;
const call = async (action, payload = {}, uid = null, ip = null) => {
  const headers = { origin: 'https://freedom.app.br', 'x-nf-client-connection-ip': ip || `10.0.0.${++ipN}` };
  if (uid) headers.authorization = `Bearer tok-${uid}`;
  const r = await handler({ httpMethod: 'POST', headers, body: JSON.stringify({ action, ...payload }) });
  return { status: r.statusCode, body: JSON.parse(r.body) };
};

console.log('\n== Login por @usuário ==');
{
  DB = makeDb(seed()); AUTH = makeAuth();
  let r = await call('login', { username: '@ana', password: 'senha-da-ana' });
  check('senha certa entra (token próprio)', r.status === 200 && r.body.token === 'custom-u1', JSON.stringify(r));
  r = await call('login', { username: 'ana', password: 'senha-da-ana' });
  check('aceita o @usuário digitado sem @', r.status === 200);
  r = await call('login', { username: '@bia', password: 'senha-da-bia' });
  check('acha o e-mail no documento privado', r.status === 200 && r.body.token === 'custom-u2');
  r = await call('login', { username: '@ana', password: 'errada' });
  check('senha errada: 401 com mensagem genérica', r.status === 401 && r.body.error === 'Usuário ou senha incorretos.');
  const r2 = await call('login', { username: '@ninguem', password: 'x' });
  check('usuário inexistente: MESMA mensagem (não revela quem existe)', r2.status === 401 && r2.body.error === r.body.error);
  check('a resposta nunca traz e-mail', !JSON.stringify(r2.body).includes('@ex.com'));
  for (let i = 0; i < 5; i++) await call('login', { username: '@ana', password: 'errada' + i });
  r = await call('login', { username: '@ana', password: 'senha-da-ana' });
  check('6 erros seguidos travam a conta por um tempo (mesmo com a senha certa)', r.status === 429, JSON.stringify(r));
  DB = makeDb(seed());
  for (let i = 0; i < 30; i++) await call('login', { username: '@x' + i, password: 'e' }, null, '9.9.9.9');
  r = await call('login', { username: '@ana', password: 'senha-da-ana' }, null, '9.9.9.9');
  check('30 erros da mesma rede travam a rede', r.status === 429);
  r = await call('login', { username: '@ana', password: 'senha-da-ana' }, null, '8.8.8.8');
  check('outra rede continua entrando', r.status === 200);
}

console.log('\n== Cadastro ==');
{
  DB = makeDb(seed()); AUTH = makeAuth();
  let r = await call('checkUsername', { username: '@ana' });
  check('@usuário em uso: indisponível', r.body.available === false);
  r = await call('checkUsername', { username: '@livre' });
  check('@usuário livre: disponível', r.body.available === true);
  r = await call('checkUsername', { username: '@joão' });
  check('acento: inválido', r.body.invalid === true);
  r = await call('register', { username: '@carla', fullName: 'Carla Dias', age: '20', gender: 'Feminino', email: 'carla@ex.com', password: '123456' });
  check('senha curta recusada', r.status === 400);
  r = await call('register', { username: '@admin', fullName: 'Hacker', email: 'h@ex.com', password: '12345678' });
  check('ninguém vira admin pelo nome', r.status === 400);
  r = await call('register', { username: '@ana', fullName: 'Outra Ana', email: 'outra@ex.com', password: '12345678' });
  check('@usuário repetido recusado', r.status === 409);
  r = await call('register', { username: '@carla', fullName: 'Carla Dias', age: '20', gender: 'Feminino', email: 'ana@ex.com', password: '12345678' });
  check('e-mail repetido recusado', r.status === 409);
  r = await call('register', { username: '@carla', fullName: 'Carla Dias', age: '20', gender: 'Feminino', email: 'carla@ex.com', password: '12345678', xp: 99999, accessStatus: 'approved', isAdmin: true });
  check('cadastro válido cria a conta', r.status === 200 && r.body.token?.startsWith('custom-'));
  const uid = r.body.token.slice(7);
  const u = DB._data.users[uid];
  check('nasce com XP 0 e saldo 0 (ignora o que o navegador mandar)', u.gamification.xp === 0 && u.gamification.frBalance === 0);
  check('nasce sem acesso e sem isAdmin', u.accessStatus === 'new' && !u.isAdmin);
  check('e-mail, idade e gênero ficam só no documento privado', !u.email && !u.age && DB._data.users_private[uid].email === 'carla@ex.com');
  check('@usuário reservado', DB._data.usernames['@carla'].uid === uid);
}

console.log('\n== Ofensiva, cota e compras ==');
{
  DB = makeDb(seed()); AUTH = makeAuth();
  let r = await call('countActivity', {}, null);
  check('sem login: 401', r.status === 401);
  r = await call('countActivity', {}, 'nv');
  check('conta sem acesso liberado: 403', r.status === 403);
  r = await call('checkin', {}, 'nv');
  check('ofensiva funciona mesmo antes da liberação', r.status === 200 && r.body.streak === 1);
  DB._data.users.u1.gamification.lastLoginDate = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  r = await call('checkin', {}, 'u1');
  check('logou ontem: ofensiva +1', r.body.streak === 4, JSON.stringify(r.body));
  r = await call('checkin', {}, 'u1');
  check('segunda vez no mesmo dia não soma', r.body.streak === 4);
  // Cota diária de 10 (era 8 até 30/12/2026).
  for (let i = 0; i < 10; i++) await call('countActivity', {}, 'u1');
  r = await call('countActivity', {}, 'u1');
  check('11º exercício do dia recusado pelo servidor', r.status === 429, JSON.stringify(r));
  r = await call('buyExtraDaily', {}, 'u1');
  check('pacote extra cobra FR$ 10', r.status === 200 && r.body.newBalance === 15);
  r = await call('countActivity', {}, 'u1');
  check('com o pacote, volta a contar', r.status === 200 && r.body.count === 11);
  r = await call('buyExtraDaily', {}, 'u2');
  check('saldo insuficiente: nada muda', r.status === 402 && DB._data.users.u2.gamification.frBalance === 3);
  r = await call('payRetake', { skill: 'grammar' }, 'u1');
  check('reteste cobra FR$ 10', r.status === 200 && r.body.newBalance === 5);
  r = await call('payRetake', { skill: 'hacking' }, 'u1');
  check('habilidade inventada recusada', r.status === 400);
  const xpAntes = DB._data.users.u1.gamification.xp;
  await call('savePlacement', { skill: 'grammar', result: { level: 'B2', score: 999, xp: 5000 } }, 'u1');
  check('nivelamento não mexe em XP e limita a nota a 100', DB._data.users.u1.gamification.xp === xpAntes && DB._data.users.u1.gamification.placementResults.grammar.score === 100);
}

console.log('\n== Perfil, seguir e desafios ==');
{
  DB = makeDb(seed()); AUTH = makeAuth();
  let r = await call('updateProfile', { age: '2001-05-03' }, 'u1');
  check('nascimento guardado inteiro', r.status === 200 && DB._data.users_private.u1.age === '2001-05-03', JSON.stringify(DB._data.users_private.u1));
  for (const ruim of ['2001-02-31', '2999-01-01', 'abc', '2001-05']) { r = await call('updateProfile', { age: ruim }, 'u1'); check(`nascimento recusado: ${ruim}`, r.status === 400); }
  r = await call('updateProfile', { fullName: 'Ana S.', age: '31', gender: 'Feminino', gamification: { xp: 1e9 } }, 'u1');
  check('atualiza perfil', r.status === 200 && DB._data.users.u1.fullName === 'Ana S.');
  check('XP enviado junto é ignorado', DB._data.users.u1.gamification.xp === 100);
  check('idade sai do documento público e vai para o privado', DB._data.users.u1.age === undefined && DB._data.users_private.u1.age === '31');
  r = await call('updateProfile', { username: '@bia' }, 'u1');
  check('não pega o @usuário de outra pessoa', r.status === 409);
  r = await call('updateProfile', { username: 'admin' }, 'u1');
  check('não vira admin trocando o @usuário', r.status === 400);
  r = await call('updateProfile', { email: 'bia@ex.com' }, 'u1');
  check('não pega o e-mail de outra pessoa', r.status === 409);
  r = await call('updateProfile', { profilePhoto: 'https://site-malicioso.com/x.png' }, 'u1');
  check('foto só do Storage da escola', r.status === 400);
  r = await call('follow', { op: 'request', targetId: 'u2' }, 'u1');
  check('pedido para seguir chega na colega', r.status === 200 && DB._data.users.u2.gamification.followRequests.includes('u1'));
  r = await call('follow', { op: 'accept', targetId: 'adm' }, 'u2');
  check('não aceita pedido que não existe', r.status === 404);
  r = await call('follow', { op: 'accept', targetId: 'u1' }, 'u2');
  check('aceitar liga os dois lados', DB._data.users.u2.gamification.followers.includes('u1') && DB._data.users.u1.gamification.following.includes('u2'));
  r = await call('follow', { op: 'unfollow', targetId: 'u2' }, 'u1');
  check('deixar de seguir desliga os dois lados', !DB._data.users.u2.gamification.followers.includes('u1') && !DB._data.users.u1.gamification.following.includes('u2'));
  const ch = { id: 'desafio-12345678', name: 'Duelo de dezembro', durationDays: 7, focus: 'Grammar', rules: 'Quem fizer mais XP', pendingInvites: ['u2'], participantStats: { u1: { xpGained: 9999 } }, endDate: 9e15 };
  r = await call('league', { challenge: ch }, 'u1');
  const c = DB._data.challenges['desafio-12345678'];
  check('cria desafio com placar zerado e datas do servidor', r.status === 200 && c.participantStats.u1.xpGained === 0 && c.endDate < Date.now() + 8 * 86400000);
  r = await call('league', { challenge: { ...ch, participantIds: ['u1', 'adm'] } }, 'adm');
  check('quem não foi convidado não entra', r.status === 403);
  r = await call('league', { challenge: { ...c, participantIds: [...c.participantIds, 'u2'] } }, 'u2');
  check('convidada aceita e entra com placar zerado', DB._data.challenges['desafio-12345678'].participantIds.includes('u2') && DB._data.challenges['desafio-12345678'].participantStats.u2.xpGained === 0);
  check('liga guarda @ de quem criou e de quem foi convidado (para o convite e o ranking)', c.info?.u1?.username === DB._data.users.u1.username && c.info?.u2?.username === DB._data.users.u2.username, JSON.stringify(c.info));
  check('perfil da liga não leva e-mail nem dados privados', !JSON.stringify(c.info).includes('@exemplo') && Object.keys(c.info.u1).sort().join() === 'name,photo,username');
  r = await call('league', { challenge: { id: 'desafio-fantasma1', name: 'X', durationDays: 3, pendingInvites: ['nao-existe', 'u2'] } }, 'u1');
  check('convite para conta que não existe é descartado', DB._data.challenges['desafio-fantasma1'].pendingInvites.join() === 'u2');
}

console.log(`\n=========== ${pass} passaram, ${fail} falharam ===========`);
if (fail) process.exit(1);
