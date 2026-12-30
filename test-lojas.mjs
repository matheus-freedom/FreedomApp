// Testes do que as lojas exigem: excluir a própria conta, mensagens com
// filtro, bloqueio, denúncia e proteção de menores. Rode: node test-lojas.mjs
import { createRequire } from 'module';
const require = createRequire(import.meta.url);

let pass = 0, fail = 0;
const check = (nome, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  FALHOU', nome, extra); } };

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
    collection: (sub) => ({ doc: (i) => ref(`${n}/${id}/${sub}`, i), ...query(`${n}/${id}/${sub}`) }),
  });
  const query = (n, filtros = [], lim = Infinity) => ({
    where: (c, op, v) => query(n, [...filtros, [c, op, v]], lim),
    limit: (l) => query(n, filtros, l),
    async get() {
      const docs = Object.entries(col(n)).filter(([, d]) => filtros.every(([c, op, v]) => { const x = c.split('.').reduce((o, k) => (o == null ? undefined : o[k]), d); return op === 'array-contains' ? Array.isArray(x) && x.includes(v) : x === v; })).slice(0, lim)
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


process.env.FIREBASE_PROJECT_ID = 'p'; process.env.FIREBASE_CLIENT_EMAIL = 'e'; process.env.FIREBASE_PRIVATE_KEY = 'k';
const base = require('./netlify/functions/lib/server-base.js');
let DB; const apagados = []; const arquivos = [];
const AUTH = {
  async verifyIdToken(t) { const [, uid, velho] = t.split('-'); return { uid, auth_time: Date.now() / 1000 - (velho ? 3600 : 5) }; },
  async deleteUser(uid) { apagados.push(uid); },
};
base.initFirebase = () => ({ db: DB, auth: AUTH });
base.FieldValue = FV;
const requireF = createRequire(new URL('./netlify/functions/x.js', import.meta.url));
const st = requireF.resolve('firebase-admin/storage');
require.cache[st] = { id: st, filename: st, loaded: true, exports: { getStorage: () => ({ bucket: () => ({ deleteFiles: async ({ prefix }) => { arquivos.push(prefix); } }) }) } };
const mod = require('./netlify/functions/lib/moderacao.js');
const convivio = require('./netlify/functions/convivio.js').handler;
const excluir = require('./netlify/functions/excluir-conta.js').handler;
const chamar = async (h, body, quem) => { const r = await h({ httpMethod: 'POST', headers: quem ? { authorization: `Bearer tok-${quem}` } : {}, body: JSON.stringify(body) }); return { status: r.statusCode, body: JSON.parse(r.body) }; };

// ── Filtro e idade ─────────────────────────────────────────────
for (const t of ['vai tomar no cu seu p0rr4', 'PORRAAA', 'você é um otário', 'what the fuck', 'F U C K? no, fuuuck', 'se mata', 'filho da puta']) check(`ofensivo: ${t}`, mod.ofensivo(t));
for (const t of ['Hi! How was your class?', 'I have to assess the assassin story', 'Bom dia, tudo bem?', 'My dog is black', 'O computador é novo', 'She has a peacock', 'Vou pra aula às 9', 'He passed the test']) check(`limpo: ${t}`, !mod.ofensivo(t));
for (const t of ['me chama no 31 99999-8888', 'https://x.com', 'meu insta é ana', 'ana@gmail.com']) check(`contato: ${t}`, mod.temContato(t));
for (const t of ['I was born in 1998', 'Class at 9:30, ok?', 'Chapter 12, page 45']) check(`sem contato: ${t}`, !mod.temContato(t));
const hoje = Date.parse('2026-12-30T15:00:00Z');
check('idades', mod.idade('2013-12-31', hoje) === 12 && mod.idade('2013-12-30', hoje) === 13 && mod.idade('25', hoje) === 25 && mod.idade('200', hoje) === null && mod.idade('', hoje) === null);

// ── Mensagens ──────────────────────────────────────────────────
const g = (o = {}) => ({ xp: 10, followers: [], following: [], followRequests: [], ...o });
const nasc = (anos) => `${new Date().getFullYear() - anos - 1}-01-01`;
const semente = () => ({
  users: {
    ana: { username: '@ana', fullName: 'Ana', gamification: g({ followers: ['bia'], following: ['bia'] }) }, bia: { username: '@bia', fullName: 'Bia', gamification: g({ followers: ['ana'], following: ['ana'] }) },
    teen: { username: '@teen', fullName: 'Teo', gamification: g({ followers: ['bia'] }) }, kid: { username: '@kid', fullName: 'Kim', gamification: g() },
    pend: { username: '@pend', accessStatus: 'pending', gamification: g() }, adm: { username: 'admin', gamification: g() },
  },
  users_private: { ana: { age: nasc(30), email: 'a@x.com' }, bia: { age: '25' }, teen: { age: nasc(15) }, kid: { age: nasc(9) } },
  usernames: { '@ana': { uid: 'ana' } },
});
DB = makeDb(semente());
const msg = (de, para, texto = 'Hello!') => chamar(convivio, { acao: 'enviar', para, texto }, de);
check('adulto com adulto', (await msg('ana', 'bia')).status === 200);
check('sem login', (await msg(null, 'bia')).status === 401);
check('conta pendente não envia nem recebe', (await msg('pend', 'ana')).status === 403 && (await msg('ana', 'pend')).status === 403);
check('para si mesmo / inexistente', (await msg('ana', 'ana')).status === 400 && (await msg('ana', 'ninguem')).status === 404);
check('ofensa recusada', (await msg('ana', 'bia', 'seu otário')).status === 422);
check('menor de 13 fora', (await msg('kid', 'ana')).status === 403 && (await msg('ana', 'kid')).status === 403);
check('quem escreve para criança não descobre a idade', (await msg('ana', 'kid')).body.error === mod.TEXTO.indisponivel);
check('adolescente só com quem se conectou', (await msg('ana', 'teen')).status === 403 && (await msg('bia', 'teen')).status === 200 && (await msg('teen', 'bia')).status === 200);
check('contato barrado com menor, livre entre adultos', (await msg('bia', 'teen', 'me chama no 31999998888')).status === 422 && (await msg('ana', 'bia', 'meu número é 31999998888')).status === 200);
check('escola fala com todos', (await msg('adm', 'kid')).status === 200 && (await msg('kid', 'adm')).status === 200);
check('só mensagens aceitas foram gravadas', Object.keys(DB._data.messages).length === 6, Object.keys(DB._data.messages).length);

// ── Bloqueio e denúncia ────────────────────────────────────────
check('bloquear', (await chamar(convivio, { acao: 'bloquear', alvo: 'ana' }, 'bia')).status === 200);
check('bloqueada não escreve, quem bloqueou também não', (await msg('ana', 'bia')).status === 403 && (await msg('bia', 'ana')).status === 403);
check('bloquear desfaz o seguir', !DB._data.users.ana.gamification.followers.includes('bia') && !DB._data.users.bia.gamification.following.includes('ana'));
check('não bloqueia a escola', (await chamar(convivio, { acao: 'bloquear', alvo: 'adm' }, 'bia')).status === 400);
const mid = Object.values(DB._data.messages).find((m) => m.senderId === 'ana').id;
check('denunciar', (await chamar(convivio, { acao: 'denunciar', alvo: 'ana', motivo: 'ofensa', detalhe: 'x', mensagemId: mid }, 'bia')).status === 200);
check('motivo inválido', (await chamar(convivio, { acao: 'denunciar', alvo: 'ana', motivo: 'zzz' }, 'bia')).status === 400);
const den = Object.values(DB._data.denuncias)[0];
check('denúncia leva a conversa e marca a mensagem', den.conversa.length === 2 && den.conversa.filter((m) => m.marcada).length === 1 && den.alvo.usuario === '@ana');
check('aluno não lista denúncias', (await chamar(convivio, { acao: 'denuncias' }, 'ana')).status === 403 && (await chamar(convivio, { acao: 'resolver', id: den.id }, 'ana')).status === 403);
check('admin lista e resolve', (await chamar(convivio, { acao: 'denuncias' }, 'adm')).body.denuncias.length === 1 && (await chamar(convivio, { acao: 'resolver', id: den.id, situacao: 'resolvida' }, 'adm')).status === 200 && (await chamar(convivio, { acao: 'denuncias' }, 'adm')).body.denuncias.length === 0);
check('desbloquear', (await chamar(convivio, { acao: 'desbloquear', alvo: 'ana' }, 'bia')).status === 200 && (await msg('ana', 'bia')).status === 200);
for (let i = 0; i < 40; i++) await msg('ana', 'bia', `oi ${i}`);
check('limite de mensagens', (await msg('ana', 'bia')).status === 429);
check('ação estranha', (await chamar(convivio, { acao: 'constructor' }, 'ana')).status === 400);

// ── Excluir a conta ────────────────────────────────────────────
const s = semente();
Object.assign(s, {
  history: { h1: { userId: 'ana' }, h2: { userId: 'bia' } }, sessions: { s1: { userId: 'ana' } }, messages: { m1: { senderId: 'ana', receiverId: 'bia' }, m2: { senderId: 'bia', receiverId: 'ana' }, m3: { senderId: 'bia', receiverId: 'teen' } },
  duels: { d1: { players: ['ana', 'bia'], info: { ana: { name: 'Ana', username: '@ana', photo: 'x' }, bia: { name: 'Bia' } }, score: { ana: 3 } } },
  challenges: { c1: { participantIds: ['ana', 'bia'], pendingInvites: [], participantStats: { ana: { xpGained: 1 }, bia: {} }, info: { ana: { name: 'Ana' }, bia: {} } } },
  ranking_snapshots: { w1: { top3: [{ userId: 'ana', fullName: 'Ana', username: '@ana', profilePhoto: 'x', xp: 9 }, { userId: 'bia', fullName: 'Bia' }] }, w2: { top3: [{ userId: 'bia', fullName: 'Bia' }] } },
  aluno_vinculos: { ana: { alunoId: 'al1' } }, aluno_aulas: { ana: {} }, push_tokens: { ana: {} }, journey_progress: { ana: {}, bia: {} }, 'users/ana/fred_chats': { f1: {} },
});
s.users_private.bia.bloqueados = ['ana'];
DB = makeDb(s);
check('sem login não exclui', (await chamar(excluir, { confirmacao: 'EXCLUIR' })).status === 401);
check('sem a palavra não exclui', (await chamar(excluir, {}, 'ana')).status === 400);
check('login antigo pede a senha', (await chamar(excluir, { confirmacao: 'EXCLUIR' }, 'ana-velho')).status === 401);
check('admin não se exclui', (await chamar(excluir, { confirmacao: 'EXCLUIR' }, 'adm')).status === 400);
check('nada saiu até aqui', apagados.length === 0 && DB._data.users.ana && Object.keys(DB._data.history).length === 2);
check('tentar excluir outra pessoa apaga só a própria', (await chamar(excluir, { confirmacao: 'EXCLUIR', uid: 'bia', userId: 'bia' }, 'ana')).status === 200 && !!DB._data.users.bia);
const resto = JSON.stringify(DB._data);
check('nada com o nome, usuário ou e-mail', !/"Ana"|@ana|a@x\.com/.test(resto), resto.match(/.{40}("Ana"|@ana|a@x\.com).{20}/)?.[0]);
check('dados dos outros ficam', DB._data.history.h2 && DB._data.messages.m3 && !DB._data.messages.m1 && !DB._data.messages.m2 && DB._data.journey_progress.bia && DB._data.duels.d1.score.ana === 3 && DB._data.ranking_snapshots.w1.top3[0].fullName === 'Conta excluída');
check('saiu das listas', !DB._data.users.bia.gamification.followers.includes('ana') && !DB._data.users_private.bia.bloqueados.includes('ana') && DB._data.challenges.c1.participantIds.join() === 'bia');
check('foto e login', arquivos.join() === 'profile_photos/ana_' && apagados.join() === 'ana');
check('rodar de novo não quebra', (await chamar(excluir, { confirmacao: 'EXCLUIR' }, 'ana')).status === 200);

// ── Lembrete da véspera ───────────────────────────────────────
const mens = requireF.resolve('firebase-admin/messaging'); const envios = []; let morto = null;
require.cache[mens] = { id: mens, filename: mens, loaded: true, exports: { getMessaging: () => ({ sendEachForMulticast: async (m) => { envios.push(m); const responses = m.tokens.map((t) => (t === morto ? { success: false, error: { code: 'messaging/registration-token-not-registered' } } : { success: true })); return { responses, successCount: responses.filter((r) => r.success).length }; } }) } };
const push = require('./netlify/functions/push.js').handler;
const { lembrar } = require('./netlify/functions/push-aulas.js')._internals;
const T1 = 'a'.repeat(40), T2 = 'b'.repeat(40);
DB = makeDb({ ...semente(), aluno_vinculos: { ana: {}, bia: {} }, aluno_aulas: { ana: { aviso: { agenda: [{ dia: 2, hora: '09:00' }], semAula: [] } }, bia: { aviso: { agenda: [{ dia: 2, hora: '19:30' }], semAula: ['2027-01-12'] } } } });
check('registra o aparelho', (await chamar(push, { acao: 'ligar', token: T1, plataforma: 'android' }, 'ana')).status === 200 && (await chamar(push, { acao: 'ligar', token: T2 }, 'bia')).status === 200);
check('push sem login ou token ruim', (await chamar(push, { acao: 'ligar', token: T1 })).status === 401 && (await chamar(push, { acao: 'ligar', token: 'x' }, 'ana')).status === 400);
const seg18 = Date.parse('2027-01-04T21:00:00Z');
check('véspera avisa quem tem aula', (await lembrar(DB, seg18)) === 2 && envios.map((e) => e.notification.title).sort().join('|') === 'Amanhã tem aula às 19h30|Amanhã tem aula às 9h', JSON.stringify(envios.map((e) => e.notification)));
check('não repete no mesmo dia', (await lembrar(DB, seg18 + 6e5)) === 0);
check('outro dia da semana não avisa', (await lembrar(DB, seg18 + 864e5)) === 0);
morto = T1;
check('data sem aula e aparelho que saiu', (await lembrar(DB, Date.parse('2027-01-11T21:00:00Z'))) === 0 && Object.keys(DB._data.push_tokens.ana.aparelhos).length === 0);
check('recesso não avisa', (await lembrar(DB, Date.parse('2026-12-28T21:00:00Z'))) === 0);
await chamar(push, { acao: 'ligar', token: T2 }, 'ana');
check('aparelho emprestado muda de dono', Object.keys(DB._data.push_tokens.bia.aparelhos).length === 0 && Object.keys(DB._data.push_tokens.ana.aparelhos).length === 1);
check('desligar', (await chamar(push, { acao: 'desligar', token: T2 }, 'ana')).status === 200 && Object.keys(DB._data.push_tokens.ana.aparelhos).length === 0);

console.log(`\n=========== ${pass} passaram, ${fail} falharam ===========`);
process.exit(fail ? 1 : 0);
