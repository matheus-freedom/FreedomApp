// ============================================================
// Testes do Fred explica: vocabulário (lib/vocab-core e function
// fred-vocab). Roda com:  node test-vocab.mjs
// Banco e Auth simulados (os mesmos do test-insta).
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
    async create(v) { if (col(n)[id] !== undefined) { const e = new Error('already exists'); e.code = 6; throw e; } col(n)[id] = JSON.parse(JSON.stringify(v)); },
  });
  const query = (n, filtros = [], lim = Infinity) => ({
    where: (c, op, v) => query(n, [...filtros, [c, op, v]], lim),
    limit: (l) => query(n, filtros, l),
    select: () => query(n, filtros, lim),
    async get() {
      const docs = Object.entries(col(n)).filter(([, d]) => filtros.every(([c, , v]) => d[c] === v)).slice(0, lim)
        .map(([id, d]) => ({ id, ref: ref(n, id), data: () => JSON.parse(JSON.stringify(d)) }));
      return { empty: docs.length === 0, docs, size: docs.length };
    },
  });
  return {
    _data: data,
    collection: (n) => ({ doc: (id) => ref(n, id), ...query(n) }),
    // Transação otimista como a do Firestore: se um documento lido mudou
    // antes do commit, roda a função de novo.
    async runTransaction(fn) {
      for (let tentativa = 0; tentativa < 10; tentativa++) {
        const ops = [], lidos = [];
        const r = await fn({
          get: async (x) => { lidos.push([x._n, x.id, JSON.stringify(col(x._n)[x.id])]); return x.get(); },
          set: (x, v, o) => ops.push(() => x.set(v, o)), update: (x, v) => ops.push(() => x.update(v)),
        });
        if (lidos.some(([n, id, v]) => JSON.stringify(col(n)[id]) !== v)) continue;
        for (const op of ops) await op();
        return r;
      }
      throw new Error('transação: contenção demais');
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
process.env.URL = 'https://webfreedom.netlify.app';
const disparos = [];
globalThis.fetch = async (url, opts) => { disparos.push({ url, body: JSON.parse(opts.body) }); return { ok: true, status: 202 }; };
const base = require('./netlify/functions/lib/server-base.js');
let DB, AUTH;
base.initFirebase = () => ({ db: DB, auth: AUTH });
base.FieldValue = FV;
const { handler } = require('./netlify/functions/fred-vocab.js');
const core = require('./netlify/functions/lib/vocab-core.js');
const CUR = require('./netlify/functions/lib/journey-curriculum.json');
const PILOTO = require('./netlify/functions/lib/vocab-piloto.json');
const errosOriginais = console.error; console.error = () => {};

const call = async (action, payload = {}, uid = null) => {
  const headers = { origin: 'https://freedom.app.br' };
  if (uid) headers.authorization = `Bearer tok-${uid}`;
  const r = await handler({ httpMethod: 'POST', headers, body: JSON.stringify({ action, ...payload }) });
  return { status: r.statusCode, body: JSON.parse(r.body) };
};

// Aula "da IA" válida para um tema qualquer (não piloto).
const quiz = (n) => Array.from({ length: n }, (_, i) => ({ question: `Pergunta número ${i + 1}?`, options: ['alpha' + i, 'beta' + i, 'gamma' + i, 'delta' + i], correctIndex: 1, explanation: 'Porque sim.' }));
const palavrasIA = (n) => Array.from({ length: n }, (_, i) => ({ en: ['meeting', 'deadline', 'report', 'client', 'office', 'email', 'schedule', 'manager', 'budget', 'team', 'invoice', 'contract'][i], pt: 'tradução ' + i, ex: `The ${['meeting', 'deadline', 'report', 'client', 'office', 'email', 'schedule', 'manager', 'budget', 'team', 'invoice', 'contract'][i]} is important today.`, dica: i === 0 ? '' : 'Dica curta demais?', img: '' }));
const aulaIA = (extra = {}) => ({ pt: 'No escritório', hook: 'Você chega no escritório e todo mundo fala dessas palavras. Vamos aprender?', palavras: palavrasIA(12), combinacoes: [{ en: 'meet a deadline', pt: 'cumprir um prazo' }], falsosAmigos: [{ en: 'pretend', pareceMas: 'pretender', significa: 'fingir' }], finalQuiz: quiz(5), ...extra });

console.log('\n== Catálogo ==');
{
  check('461 aulas de vocabulário diferentes', core.VOCAB_CATALOG.length === 461, String(core.VOCAB_CATALOG.length));
  const fam = core.resolveVocab({ id: 'V_A1_family' });
  check('Family A1 existe e aparece no step 1 da Freedom', fam && fam.journeys.some(j => j.journey === 'freedom' && j.step === 1), JSON.stringify(fam));
  check('Id inválido não resolve', core.resolveVocab({ id: 'V_A1_xyz' }) === null && core.resolveVocab({ id: 42 }) === null);
  // Todo tema de todo step resolve
  let todos = true;
  for (const j of ['freedom', 'business', 'young', 'traveler']) for (const l of ['A1', 'A2', 'B1', 'B2', 'C1']) CUR.grammar[l].forEach((_, i) => {
    const t = CUR.journeys[j].vocab[l][i % CUR.journeys[j].vocab[l].length];
    const e = core.resolveVocab({ id: core.vocabId(l, t) });
    if (!e || !e.journeys.some(x => x.journey === j && x.step === i + 1)) todos = false;
  });
  check('Todo step de todas as jornadas tem a sua aula, com o step certo', todos);
  check('Piloto: os 15 temas da Freedom A1 têm palavras prontas', PILOTO.temas.every(t => core.pilotoDe(core.resolveVocab({ id: core.vocabId('A1', t.nome) }))));
}

console.log('\n== Normalização ==');
{
  const e = core.resolveVocab({ id: core.vocabId('A2', CUR.journeys.business.vocab.A2[0]) });
  const ok = core.normalizeVocabLesson(aulaIA(), e);
  check('Aula válida passa', !!ok && ok.palavras.length === 12 && ok.finalQuiz.length === 5, JSON.stringify(ok && ok.palavras.length));
  check('Dica curta demais é descartada e a boa fica', ok && !ok.palavras[0].dica && ok.palavras[1].dica, JSON.stringify(ok && ok.palavras.slice(0, 2)));
  const comFig = core.normalizeVocabLesson(aulaIA({ palavras: [...palavrasIA(10), { en: 'doctor', pt: 'médico', ex: 'The doctor is nice.', dica: '', img: '' }, { en: 'teacher', pt: 'professor', ex: 'My teacher is from Canada.', dica: '', img: 'nao_existe' }] }), e);
  check('Figura achada pelo nome da palavra (doctor)', comFig && comFig.palavras.find(p => p.en === 'doctor').img === 'doctor', JSON.stringify(comFig && comFig.palavras.find(p => p.en === 'doctor')));
  check('Figura inventada pela IA é trocada pela do banco (teacher)', comFig && comFig.palavras.find(p => p.en === 'teacher').img === 'teacher');
  const dupFig = core.normalizeVocabLesson(aulaIA({ palavras: [...palavrasIA(9), { en: 'lawyer', pt: 'advogado', ex: 'My lawyer is very good.', dica: '', img: '' }, { en: 'law', pt: 'lei', ex: 'It is the law here.', dica: '', img: '' }] }), e);
  const fl = dupFig && dupFig.palavras.find(p => p.en === 'lawyer'), fw = dupFig && dupFig.palavras.find(p => p.en === 'law');
  check('Mesma figura em duas palavras: fica só na primeira', fl && fl.img === 'scales_of_justice' && fw && fw.img === null, JSON.stringify([fl, fw]));
  check('Palavra abstrata fica sem figura', ok && ok.palavras.find(p => p.en === 'deadline').img === null);
  const ruim = aulaIA({ palavras: palavrasIA(12).map((p, i) => (i < 6 ? { ...p, ex: 'Frase sem a palavra.' } : p)) });
  check('Menos de 8 palavras com frase que usa a palavra é recusada', core.normalizeVocabLesson(ruim, e) === null);
  check('Quiz com menos de 3 questões é recusado', core.normalizeVocabLesson(aulaIA({ finalQuiz: quiz(2) }), e) === null);
  check('Gancho curto é recusado', core.normalizeVocabLesson(aulaIA({ hook: 'Oi' }), e) === null);
  const dup = core.normalizeVocabLesson(aulaIA({ palavras: [...palavrasIA(12), palavrasIA(1)[0]] }), e);
  check('Palavra repetida entra uma vez só', dup && dup.palavras.filter(p => p.en === 'meeting').length === 1);
  const q = core.normalizeVocabLesson(aulaIA({ finalQuiz: [...quiz(4), { question: 'Opções repetidas?', options: ['a', 'a', 'b', 'c'], correctIndex: 0, explanation: '' }] }), e);
  check('Questão com opções repetidas é descartada', q && q.finalQuiz.length === 4);
  // Piloto: palavras vêm do arquivo, não da IA
  const fam = core.resolveVocab({ id: 'V_A1_family' });
  const p = core.normalizeVocabLesson(aulaIA(), fam);
  const pil = PILOTO.temas.find(t => t.nome === 'Family');
  check('Piloto: palavras e figuras do arquivo, não da IA', p && p.palavras.length === pil.palavras.length && p.palavras[0].en === pil.palavras[0].en && p.palavras[0].img === pil.palavras[0].img);
  check('Prompt do piloto manda usar as palavras prontas', core.buildVocabPrompt(fam).includes('AS PALAVRAS JÁ ESTÃO ESCOLHIDAS'));
  check('Prompt de outro tema lista as figuras e o público', core.buildVocabPrompt(e).includes('FIGURAS DISPONÍVEIS') && core.buildVocabPrompt(e).includes('business'));
}

console.log('\n== Nota do quiz ==');
{
  const aula = { finalQuiz: [0, 1, 2, 3, 0].map(c => ({ correctIndex: c })) };
  check('3 de 5 = 60% passa', core.scoreVocabQuiz(aula, [0, 1, 2, 0, 1]).passed === true);
  check('2 de 5 = 40% não passa', core.scoreVocabQuiz(aula, [0, 1, 0, 0, 1]).passed === false);
  check('Sem respostas = 0', core.scoreVocabQuiz(aula, null).pct === 0);
}

console.log('\n== Function fred-vocab ==');
const HOJE = new Date().toISOString().slice(0, 10);
const seed = () => ({ users: {
  u1: { userId: 'u1', username: '@ana', accessStatus: 'approved', gamification: { xp: 1000, dailyXpEarned: 100, lastXpGainDate: HOJE } },
  u2: { userId: 'u2', username: '@bia', accessStatus: 'approved', gamification: { xp: 5000, dailyXpEarned: 990, lastXpGainDate: HOJE } },
  vis: { userId: 'vis', username: '@vis', accessStatus: 'approved', accessType: 'challenge_only', gamification: {} },
  adm: { userId: 'adm', username: 'admin', isAdmin: true, accessStatus: 'approved', gamification: {} },
} });
{
  DB = makeDb(seed()); AUTH = makeAuth(); AUTH.users.vis = { email: 'v@ex.com' };
  const ID = 'V_A1_family';
  let r = await call('get', { id: ID });
  check('Sem login: 401', r.status === 401, JSON.stringify(r));
  r = await call('get', { id: 'V_A1_nada' }, 'u1');
  check('Tema que não existe: 400', r.status === 400);
  r = await call('get', { id: ID }, 'vis');
  check('Visitante (só desafios) não abre: 403', r.status === 403);
  r = await call('get', { id: ID }, 'u1');
  check('Primeiro pedido: generating e dispara a geração assinada', r.body.status === 'generating' && disparos.length === 1 && disparos[0].url.endsWith('/fred-vocab-background') && disparos[0].body.signature, JSON.stringify(r.body));
  check('Pedido registrado no banco', DB._data.fred_vocab[ID].status === 'generating');
  r = await call('get', { id: ID }, 'u2');
  check('Segundo aluno enquanto gera: generating, sem novo disparo', r.body.status === 'generating' && disparos.length === 1);
  const fam = core.resolveVocab({ id: ID });
  DB._data.fred_vocab[ID] = { status: 'ready', content: core.normalizeVocabLesson(aulaIA(), fam) };
  r = await call('get', { id: ID }, 'u1');
  check('Pronta: devolve a aula', r.body.status === 'ready' && r.body.lesson.palavras.length > 8);
  const certas = r.body.lesson.finalQuiz.map(q => q.correctIndex);
  r = await call('complete', { id: ID, answers: certas.map(c => (c + 1) % 4) }, 'u1');
  check('Quiz errado: não passa e não dá XP', r.status === 200 && !r.body.passed && r.body.xpGained === 0 && DB._data.users.u1.gamification.xp === 1000, JSON.stringify(r.body));
  r = await call('complete', { id: ID, answers: certas }, 'u1');
  check('Quiz certo: passa e ganha 40 XP', r.body.passed && r.body.xpGained === 40 && DB._data.users.u1.gamification.xp === 1040, JSON.stringify(r.body));
  check('XP entra no teto do dia', DB._data.users.u1.gamification.dailyXpEarned === 140);
  check('Histórico gravado (conta no ranking)', Object.values(DB._data.history || {}).some(h => h.userId === 'u1' && h.theme === 'Vocabulário' && h.xpGained === 40));
  check('Progresso guardado com a chave V_', DB._data.fred_progress.u1.lessons[ID].completedAt > 0);
  r = await call('complete', { id: ID, answers: certas }, 'u1');
  check('Refazer não dá XP de novo', r.body.xpGained === 0 && r.body.alreadyCompleted && DB._data.users.u1.gamification.xp === 1040);
  r = await call('complete', { id: ID, answers: certas }, 'u2');
  check('Perto do teto: ganha só o que cabe (10 XP)', r.body.xpGained === 10 && r.body.dailyCapped === true, JSON.stringify(r.body));
  r = await call('complete', { id: 'V_A1_greetings-e-introductions', answers: [0] }, 'u1');
  check('Completar aula que não está pronta: 400', r.status === 400, JSON.stringify(r));
  r = await call('regenerate', { id: ID }, 'u1');
  check('Regerar: só o admin', r.status === 403);
  r = await call('regenerate', { id: ID }, 'adm');
  check('Admin regera: volta para generating e dispara', r.body.status === 'generating' && DB._data.fred_vocab[ID].status === 'generating' && disparos.length === 2);
  DB._data.fred_vocab[ID] = { status: 'error', attempts: 3 };
  r = await call('get', { id: ID }, 'u1');
  check('Depois de 3 falhas: avisa para chamar o professor', r.body.status === 'failed');
}

console.log('\n== Geração antecipada (painel admin) ==');
{
  const warm = require('./netlify/functions/lib/vocab-warm.js');
  const agora = Date.now();
  const ordem = warm.CATALOGO_EM_ORDEM;
  check('Ordem: A1 primeiro, C1 por último', ordem[0].level === 'A1' && ordem[ordem.length - 1].level === 'C1' && ordem.length === 461);
  const niveis = ordem.map(e => ['A1', 'A2', 'B1', 'B2', 'C1'].indexOf(e.level));
  check('Ordem: nenhum nível volta para trás', niveis.every((n, i) => i === 0 || n >= niveis[i - 1]));
  check('Estados: falta, pronta, gerando, parada, erro, falhou',
    warm.estadoDoTema(undefined, agora) === 'falta'
    && warm.estadoDoTema({ status: 'ready' }, agora) === 'pronta'
    && warm.estadoDoTema({ status: 'generating', updatedAt: agora - 60000 }, agora) === 'gerando'
    && warm.estadoDoTema({ status: 'generating', updatedAt: agora - 11 * 60000 }, agora) === 'parada'
    && warm.estadoDoTema({ status: 'error', attempts: 1 }, agora) === 'erro'
    && warm.estadoDoTema({ status: 'error', attempts: 3 }, agora) === 'falhou');
  const [a, b, c, d, e2] = ordem;
  const docs = {
    [a.id]: { status: 'ready', usage: { entrada: 1000, saida: 500 } },
    [b.id]: { status: 'generating', updatedAt: agora - 1000 },
    [c.id]: { status: 'error', attempts: 3, lastError: 'quota' },
    [d.id]: { status: 'error', attempts: 1 },
  };
  const plano = warm.planoAquecimento(docs, agora, 3);
  check('Plano: respeita o máximo contando as que já estão gerando (3 - 1 = 2)', plano.length === 2, JSON.stringify(plano.map(x => x.id)));
  check('Plano: tenta de novo a que deu erro e pula a que falhou 3 vezes', plano[0].id === d.id && plano[1].id === e2.id && !plano.some(x => x.id === c.id || x.id === a.id));
  check('Plano: nada a disparar quando o máximo já está gerando', warm.planoAquecimento(docs, agora, 1).length === 0);
  const res = warm.resumoAquecimento(docs, agora);
  check('Resumo: contagem certa', res.contagem.pronta === 1 && res.contagem.gerando === 1 && res.contagem.falhou === 1 && res.contagem.erro === 1 && res.contagem.falta === 457, JSON.stringify(res.contagem));
  check('Resumo: por nível e uso de IA somado', res.porNivel.A1.total === 60 && res.porNivel.A1.prontas === 1 && res.uso.entrada === 1000 && res.uso.saida === 500);
  check('Resumo: lista os problemas com o erro', res.problemas.length === 2 && res.problemas.some(p => p.id === c.id && p.erro === 'quota' && p.estado === 'falhou'));

  DB = makeDb({ users: { u1: { username: 'ana', gamification: { xp: 0 } }, adm: { username: 'admin', isAdmin: true, gamification: { xp: 0 } } }, fred_vocab: { [a.id]: { status: 'ready' } } });
  AUTH = makeAuth();
  disparos.length = 0;
  let r = await call('adminStatus', {}, 'u1');
  check('Status: só o admin', r.status === 403);
  r = await call('adminWarm', { max: 4 }, 'u1');
  check('Gerar: só o admin', r.status === 403 && disparos.length === 0);
  r = await call('adminStatus', {}, 'adm');
  check('Status do admin: 1 pronta, 460 faltando', r.status === 200 && r.body.contagem.pronta === 1 && r.body.contagem.falta === 460, JSON.stringify(r.body.contagem));
  r = await call('adminWarm', { max: 4 }, 'adm');
  check('Gerar: dispara 4 e marca como gerando', r.status === 200 && r.body.disparadas.length === 4 && disparos.length === 4 && r.body.disparadas.every(id => DB._data.fred_vocab[id].status === 'generating' && DB._data.fred_vocab[id].prewarm === true), JSON.stringify(r.body.disparadas));
  check('Gerar: começa pelo A1 e pula a pronta', r.body.disparadas.every(id => id.startsWith('V_A1_')) && !r.body.disparadas.includes(a.id));
  check('Gerar: assinatura da background em cada disparo', disparos.every(x => x.url.endsWith('/fred-vocab-background') && x.body.signature));
  r = await call('adminWarm', { max: 4 }, 'adm');
  check('Gerar de novo logo depois: nada (4 já gerando)', r.body.disparadas.length === 0 && disparos.length === 4);
  disparos.length = 0;
  DB._data.fred_vocab = {};
  const rh = await handler({ httpMethod: 'POST', headers: { origin: 'https://freedom.app.br', host: 'deploy-preview-16--webfreedom.netlify.app', authorization: 'Bearer tok-adm' }, body: JSON.stringify({ action: 'adminWarm', max: 1 }) });
  check('Endereço de teste dispara a própria background (não a da produção)', rh.statusCode === 200 && disparos.length === 1 && disparos[0].url === 'https://deploy-preview-16--webfreedom.netlify.app/.netlify/functions/fred-vocab-background', JSON.stringify(disparos.map(d => d.url)));
  disparos.length = 0;
  await handler({ httpMethod: 'POST', headers: { origin: 'https://freedom.app.br', host: 'site-malicioso.com', authorization: 'Bearer tok-adm' }, body: JSON.stringify({ action: 'adminWarm', max: 2 }) });
  check('Host estranho não é usado: cai no endereço do site', disparos.length === 1 && disparos[0].url.startsWith('https://webfreedom.netlify.app/'), JSON.stringify(disparos.map(d => d.url)));
  r = await call('adminWarm', { max: 99 }, 'adm');
  check('Máximo limitado a 8 ao mesmo tempo', r.body.disparadas.length === 6 && r.body.contagem.gerando === 8, JSON.stringify(r.body.contagem));
}

console.log('\n== Geração antecipada no servidor (correntes) ==');
{
  const aq = require('./netlify/functions/lib/vocab-aquecer.js');
  const warm = require('./netlify/functions/lib/vocab-warm.js');
  DB = makeDb({ users: { adm: { username: 'admin', isAdmin: true, gamification: { xp: 0 } } } });
  AUTH = makeAuth();
  disparos.length = 0;
  let r = await call('adminWarm', { max: 3 }, 'adm');
  check('Ligar: grava ativo e dispara 3', r.body.ativo === true && DB._data.fred_vocab_meta.aquecimento.ativo === true && disparos.length === 3);
  r = await call('adminStatus', {}, 'adm');
  check('Status mostra que está ligada', r.body.ativo === true && r.body.contagem.gerando === 3);
  // Uma aula termina: a corrente dispara a próxima
  const primeira = r.body && Object.keys(DB._data.fred_vocab)[0];
  DB._data.fred_vocab[primeira].status = 'ready';
  disparos.length = 0;
  let d = await aq.continuarAquecimento(DB, 'https://deploy-preview-16--webfreedom.netlify.app');
  check('Corrente: uma pronta, dispara mais uma (volta a 3 gerando)', d.length === 1 && disparos.length === 1 && disparos[0].url.startsWith('https://deploy-preview-16--'), JSON.stringify(d));
  r = await call('adminWarm', { ligar: false }, 'adm');
  check('Pausar: ativo false e nada disparado', r.body.ativo === false && DB._data.fred_vocab_meta.aquecimento.ativo === false && r.body.disparadas.length === 0);
  disparos.length = 0;
  d = await aq.continuarAquecimento(DB, 'https://x--webfreedom.netlify.app');
  check('Pausada: a corrente para', d.length === 0 && disparos.length === 0);
  // Tudo pronto: a última corrente desliga sozinha
  DB._data.fred_vocab = {};
  for (const e of warm.CATALOGO_EM_ORDEM) DB._data.fred_vocab[e.id] = { status: 'ready' };
  DB._data.fred_vocab_meta.aquecimento.ativo = true;
  d = await aq.continuarAquecimento(DB, 'https://x--webfreedom.netlify.app');
  check('Nada a gerar: a corrente desliga o ativo', d.length === 0 && DB._data.fred_vocab_meta.aquecimento.ativo === false && DB._data.fred_vocab_meta.aquecimento.terminadoEm > 0);
}

console.log('\n== Créditos do Gemini esgotados (erro 402) ==');
{
  const warm = require('./netlify/functions/lib/vocab-warm.js');
  const MSG402 = '{"error":{"code":402,"message":"Your prepayment credits are depleted. Please go to AI Studio at https://aistudio.google.com/projects to manage your project and billing.","status":"RESOURCE_EXHAUSTED"}}';
  check('Reconhece o erro 402 de crédito do Google', warm.ehSemCredito(MSG402) && warm.ehSemCredito('Créditos do Gemini esgotados (erro 402 do Google).'));
  check('Não confunde com outros erros', !warm.ehSemCredito('Conteúdo inválido (gemini-3.1-pro-preview, tentativa 2)') && !warm.ehSemCredito('429 Too Many Requests') && !warm.ehSemCredito(null));

  // Gemini falso que sempre responde 402 (injetado antes de carregar a background).
  let chamadas = 0;
  // modo: '402' (sem crédito) ou 'invalido' (erro rápido que não é de crédito)
  globalThis.__modoGemini = '402';
  require.cache[require.resolve('@google/genai')] = { id: 'genai-falso', filename: 'genai-falso', loaded: true,
    exports: { GoogleGenAI: class { constructor() { this.models = { generateContent: async () => { chamadas++; throw new Error(globalThis.__modoGemini === '402' ? MSG402 : 'Conteúdo inválido (teste)'); } }; } } } };
  process.env.GEMINI_API_KEY = 'chave-de-teste';
  const bg = require('./netlify/functions/fred-vocab-background.js');
  const { signScoped } = require('./netlify/functions/lib/journey-sign.js');

  DB = makeDb({ users: { adm: { username: 'admin', isAdmin: true, gamification: { xp: 0 } } } });
  AUTH = makeAuth();
  disparos.length = 0;
  let r = await call('adminWarm', { max: 3 }, 'adm');
  const [id1] = r.body.disparadas;
  DB._data.fred_vocab[id1].attempts = 1;
  const claim1 = DB._data.fred_vocab[id1].claim;
  check('Reserva: cada tema disparado leva um claim e o disparo manda o mesmo claim', !!claim1 && disparos.find(x => x.body.id === id1)?.body.claim === claim1);
  disparos.length = 0;
  const bgCall = (id, claim) => bg.handler({ httpMethod: 'POST', headers: { host: 'deploy-preview-16--webfreedom.netlify.app' }, body: JSON.stringify({ id, claim, signature: signScoped('fred-vocab', id) }) });
  const rb = await bgCall(id1, claim1);
  const doc = DB._data.fred_vocab[id1];
  const meta = DB._data.fred_vocab_meta.aquecimento;
  check('402: para no primeiro erro (não tenta o outro modelo)', rb.statusCode === 200 && chamadas === 1, String(chamadas));
  check('402: o tema não perde tentativa', doc.status === 'error' && doc.attempts === 1 && /Créditos do Gemini/.test(doc.lastError), JSON.stringify(doc));
  check('402: a geração pausa sozinha e guarda o motivo', meta.ativo === false && meta.motivo === 'sem-credito' && meta.pausadoEm > 0, JSON.stringify(meta));
  check('402: não dispara a próxima aula', disparos.length === 0);
  r = await call('adminStatus', {}, 'adm');
  check('Status mostra o motivo e quantos temas pararam por crédito', r.body.motivo === 'sem-credito' && r.body.semCredito === 1, JSON.stringify({ m: r.body.motivo, s: r.body.semCredito }));

  // Temas que "falharam 3 vezes" por crédito (antes desta correção) voltam ao religar.
  DB._data.fred_vocab[id1] = { ...doc, attempts: 3, lastError: MSG402 };
  const outro = warm.CATALOGO_EM_ORDEM.find(e => !DB._data.fred_vocab[e.id]).id;
  DB._data.fred_vocab[outro] = { status: 'error', attempts: 3, lastError: 'Conteúdo inválido' };
  disparos.length = 0;
  r = await call('adminWarm', { max: 8 }, 'adm');
  check('Religar: tema que falhou por crédito volta a ter tentativas', DB._data.fred_vocab[id1].attempts === 0 && DB._data.fred_vocab_meta.aquecimento.motivo === null && DB._data.fred_vocab_meta.aquecimento.ativo === true, JSON.stringify(DB._data.fred_vocab[id1]));
  check('Religar: falha de verdade (conteúdo inválido) continua parada', DB._data.fred_vocab[outro].attempts === 3);
  r = await call('adminWarm', { max: 8, repetirFalhas: true }, 'adm');
  check('"Gerar de novo as que falharam": todas voltam a ter tentativas', DB._data.fred_vocab[outro].attempts === 0);

  // ── Correção de 02/01: disparos repetidos e cascata de erros ──
  console.log('\n== Geração em lote: reserva, tentativas e freio ==');
  DB = makeDb({ users: { adm: { username: 'admin', isAdmin: true, gamification: { xp: 0 } } } });
  disparos.length = 0; chamadas = 0; globalThis.__modoGemini = 'invalido';
  const erroOriginal2 = console.error; console.error = () => {};
  r = await call('adminWarm', { max: 2 }, 'adm');
  const [a1] = r.body.disparadas;
  const claimA = DB._data.fred_vocab[a1].claim;
  // Mesmo disparo chegando duas vezes (o que aconteceu milhares de vezes em 30/12):
  const antes = chamadas;
  await bgCall(a1, 'claim-velho');
  check('Disparo sem a reserva atual não chama o Gemini', chamadas === antes);
  await bgCall(a1, claimA);
  const depois1 = chamadas;
  await bgCall(a1, claimA);
  check('O mesmo claim não gera duas vezes (a reserva é liberada ao terminar)', chamadas === depois1, `${depois1} -> ${chamadas}`);
  check('Falha comum soma 1 tentativa pelo banco, e a corrente reserva de novo com outro claim', DB._data.fred_vocab[a1].attempts === 1 && DB._data.fred_vocab[a1].claim !== claimA, JSON.stringify(DB._data.fred_vocab[a1]));
  // Reservas simultâneas do mesmo tema: só uma ganha.
  const vocabAq = require('./netlify/functions/lib/vocab-aquecer.js');
  const ent = warm.CATALOGO_EM_ORDEM.find(e => !DB._data.fred_vocab[e.id]);
  const [c1, c2] = await Promise.all([vocabAq.reservarTema(DB, ent), vocabAq.reservarTema(DB, ent)]);
  check('Duas reservas do mesmo tema ao mesmo tempo: só uma ganha', (!!c1) !== (!!c2));
  // Corrente com erro rápido: para sozinha em vez de disparar sem fim.
  DB = makeDb({ users: { adm: { username: 'admin', isAdmin: true, gamification: { xp: 0 } } } });
  disparos.length = 0; chamadas = 0;
  await call('adminWarm', { max: 5 }, 'adm');
  let rodadas = 0;
  while (disparos.length && rodadas < 500) {
    const d = disparos.shift();
    await bgCall(d.body.id, d.body.claim);
    rodadas++;
  }
  console.error = erroOriginal2;
  const metaF = DB._data.fred_vocab_meta.aquecimento;
  check('Erro rápido em série: a geração pausa sozinha com "muitas-falhas"', metaF.ativo === false && metaF.motivo === 'muitas-falhas', JSON.stringify(metaF));
  check('…depois de poucas execuções (não milhares)', rodadas <= 20, String(rodadas));
  const tentMax = Math.max(...Object.values(DB._data.fred_vocab).map(d => d.attempts || 0));
  check('Nenhum tema passou de 3 tentativas', tentMax <= 3, String(tentMax));

  // Teto de disparos por rodada
  DB = makeDb({ users: { adm: { username: 'admin', isAdmin: true, gamification: { xp: 0 } } }, fred_vocab_meta: { aquecimento: { ativo: true, max: 5, disparos: vocabAq.DISPAROS_MAX() } } });
  const lancados = await vocabAq.continuarAquecimento(DB, 'https://deploy-preview-16--webfreedom.netlify.app');
  check('Teto de disparos (3 por tema): pausa com "limite-disparos" sem disparar', lancados.length === 0 && DB._data.fred_vocab_meta.aquecimento.motivo === 'limite-disparos');

  // Aluno abrindo aula que falhou por crédito: espera 10 min entre tentativas.
  console.log('\n== Aula sob demanda sem crédito ==');
  const temaC = warm.CATALOGO_EM_ORDEM[5];
  DB = makeDb({ users: { u1: { username: 'ana', gamification: { xp: 0 } } },
    fred_vocab: { [temaC.id]: { id: temaC.id, level: temaC.level, theme: temaC.theme, status: 'error', attempts: 3, lastError: 'Créditos do Gemini esgotados (erro 402 do Google). Recarregue no AI Studio.', updatedAt: Date.now() - 60 * 1000 } } });
  disparos.length = 0;
  r = await call('get', { id: temaC.id }, 'u1');
  check('Dentro dos 10 min: responde "indisponível" e não dispara', r.body.status === 'failed' && /temporariamente indisponíveis/.test(r.body.error) && disparos.length === 0, JSON.stringify(r.body));
  DB._data.fred_vocab[temaC.id].updatedAt = Date.now() - 11 * 60 * 1000;
  r = await call('get', { id: temaC.id }, 'u1');
  check('Depois de 10 min: tenta de novo com as tentativas devolvidas', r.body.status === 'generating' && disparos.length === 1 && DB._data.fred_vocab[temaC.id].attempts === 0 && !!disparos[0].body.claim, JSON.stringify(DB._data.fred_vocab[temaC.id]));
  r = await call('get', { id: temaC.id }, 'u1');
  check('Enquanto gera, a tela pergunta e nada é disparado de novo', r.body.status === 'generating' && disparos.length === 1);
  globalThis.__modoGemini = '402';
}

console.error = errosOriginais;
console.log(`\n${pass} passaram, ${fail} falharam`);
process.exit(fail ? 1 : 0);
