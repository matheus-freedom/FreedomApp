// Testes do Christmas Challenge.
//   node test-christmas.mjs
// 1) Regras puras (lib/christmas-core.js): calendário, corações,
//    prazos, sorteio, variedade dos contextos, prompts.
// 2) A function christmas.js + award-activity.js INTEIRAS contra um
//    Firestore falso em memória, com relógio e IA falsos.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const core = require('./netlify/functions/lib/christmas-core.js');
const CTX = require('./netlify/functions/lib/christmas-contexts.js');
const { genderOfName } = require('./netlify/functions/lib/tts-speakers.js');
const { makeDb, installFakeAdmin } = require('./preview/fake-firestore.cjs');

let ok = 0, fail = 0;
const t = async (name, fn) => {
  try { await fn(); ok++; console.log('  ✅', name); }
  catch (e) { fail++; console.log('  ❌', name, '\n     ', e && e.stack ? e.stack.split('\n').slice(0, 3).join('\n      ') : e); }
};
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} esperado ${JSON.stringify(b)}, veio ${JSON.stringify(a)}`); };
const yes = (v, m = 'esperado verdadeiro') => { if (!v) throw new Error(m); };

const H = 3600 * 1000;
// Hora de Brasília → ms. dia = dia de dezembro.
const sp = (dec, h = 12, m = 0) => Date.UTC(2026, 11, dec, h + 3, m);
// Participante que fez os dias listados (map dia → hora da conclusão).
const withDays = (map) => {
  const days = {};
  for (const [d, at] of Object.entries(map)) days[d] = { slots: { 0: { at }, 1: { at }, 2: { at } } };
  return { days };
};

console.log('\n1) Calendário');
await t('Dia 1 começa 01/12 00:00 de Brasília e o dia 24 termina 24/12 23:59', () => {
  eq(core.dayNumberAt(sp(1, 0, 0)), 1);
  eq(core.dayNumberAt(sp(1, 0, 0) - 1), 0, 'um ms antes');
  eq(core.dayNumberAt(sp(30 - 30 + 0, 12) ), core.dayNumberAt(sp(0, 12)));
  eq(core.dayNumberAt(sp(24, 23, 59)), 24);
  eq(core.dayNumberAt(sp(25, 0, 0)), 25);
  eq(new Date(core.START_MS).toISOString(), '2026-12-01T03:00:00.000Z');
});
await t('Cada dia tem 3 tipos diferentes e, nos 24 dias, cada tipo aparece 14 ou 15 vezes', () => {
  const count = {};
  for (let d = 1; d <= 24; d++) {
    const plan = core.dayPlan(d);
    eq(new Set(plan).size, 3, `dia ${d}`);
    plan.forEach(k => { count[k] = (count[k] || 0) + 1; });
  }
  Object.values(count).forEach(n => yes(n === 14 || n === 15, `contagem ${n}`));
  eq(core.dayPlan(1), ['grammar', 'vocabulary', 'reading']);
  eq(core.dayPlan(2), ['listening', 'writing', 'grammar']);
});

console.log('\n2) Corações e prazos');
const STATE = (p, now) => core.computeStatus(p, now);
await t('Fez tudo em dia: 2 corações e entra no sorteio', () => {
  const map = {}; for (let d = 1; d <= 24; d++) map[d] = sp(d, 20);
  const s = STATE(withDays(map), sp(26, 1));
  eq([s.hearts, s.misses, s.eliminated, s.eligible, s.daysDone, s.entries], [2, 0, false, true, 24, 1]);
});
await t('Perdeu o prazo uma vez mas fez nas +24h: −1 coração, segue no sorteio', () => {
  const map = { 1: sp(1, 20), 2: sp(3, 9), 3: sp(3, 22) };
  const s = STATE(withDays(map), sp(3, 23));
  eq(s.days[1].state, 'late'); eq(s.hearts, 1); eq(s.eliminated, false);
});
await t('Durante as +24h o dia aparece como "grace" e já custa o coração', () => {
  const s = STATE(withDays({ 1: sp(1, 20) }), sp(3, 10));
  eq(s.days[1].state, 'grace'); eq(s.hearts, 1); eq(s.playable, [2, 3]);
});
await t('Não fez nem nas +24h: −2 corações e o dia fecha', () => {
  const s = STATE(withDays({ 1: sp(1, 20), 3: sp(3, 10) }), sp(4, 1));
  eq(s.days[1].state, 'missed'); eq(s.hearts, 0); eq(s.eliminated, false);
  eq(core.canPlayDay(withDays({}), 2, sp(4, 1)), false);
});
await t('3ª perda de prazo elimina — mas continua podendo jogar', () => {
  const p = withDays({ 1: sp(2, 10), 2: sp(3, 10), 3: sp(4, 10) });
  const s = STATE(p, sp(4, 11));
  eq(s.misses, 3); eq(s.eliminated, true); eq(s.entries, 0);
  eq(core.canPlayDay(p, 4, sp(4, 11)), true);
});
await t('Entrou dia 5: dias 1-3 contam como perdidos (2+2+2 = eliminado)', () => {
  const s = STATE({ joinedAt: sp(5, 9) }, sp(5, 9));
  eq(s.days.slice(0, 4).map(d => d.state), ['missed', 'missed', 'missed', 'grace']);
  eq(s.eliminated, true);
});
await t('Não dá para adiantar: amanhã está trancado', () => {
  eq(core.canPlayDay({}, 2, sp(1, 23, 59)), false);
  eq(core.canPlayDay({}, 1, sp(1, 23, 59)), true);
  eq(core.canPlayDay({}, 1, sp(0, 23, 59)), false, 'antes do início');
});
await t('Dia 24 pode ser feito atrasado no dia 25; dia 26 acabou tudo', () => {
  eq(core.canPlayDay({}, 24, sp(25, 22)), true);
  eq(core.canPlayDay({}, 24, sp(26, 0, 1)), false);
  eq(STATE({}, sp(26, 1)).finished, true);
});
await t('Concluir 2 de 3 exercícios não fecha o dia', () => {
  const p = { days: { 1: { slots: { 0: { at: sp(1, 9) }, 1: { at: sp(1, 10) } } } } };
  eq(core.completedAtOf(p, 1), null);
  eq(STATE(p, sp(2, 1)).days[0].state, 'grace');
});
await t('Sorteio: 1 + stories aprovados, no máximo 6 entradas', () => {
  const base = withDays({ 1: sp(1, 9) });
  eq(STATE({ ...base, storiesApproved: 3 }, sp(1, 10)).entries, 4);
  eq(STATE({ ...base, storiesApproved: 9 }, sp(1, 10)).entries, 6);
});

console.log('\n3) Variedade dos contextos');
await t('Na mesma vertente, os 60 cenários aparecem antes de qualquer repetição', () => {
  for (const theme of core.THEME_IDS) {
    const seen = [];
    for (let d = 1; d <= 20; d++) for (let s = 0; s < 3; s++) seen.push(core.exerciseSpec(d, s, 'B1', theme).scenario);
    eq(new Set(seen).size, 60, theme);
  }
});
await t('Dias vizinhos não caem em cenários parecidos (índices distantes)', () => {
  const list = CTX.SCENARIOS.travel;
  for (let d = 1; d < 24; d++) {
    const a = list.indexOf(core.exerciseSpec(d, 0, 'A2', 'travel').scenario);
    const b = list.indexOf(core.exerciseSpec(d + 1, 0, 'A2', 'travel').scenario);
    yes(Math.min(Math.abs(a - b), 60 - Math.abs(a - b)) >= 5, `dia ${d}`);
  }
});
await t('Elenco variado, sem nomes batidos, e vozes do áudio com gênero reconhecido', () => {
  const names = new Set();
  for (let d = 1; d <= 24; d++) for (let s = 0; s < 3; s++) {
    const sp2 = core.exerciseSpec(d, s, 'B2', 'general');
    sp2.cast.forEach(n => { names.add(n); yes(!CTX.BANNED_NAMES.includes(n), n); });
    eq(new Set(sp2.cast).size, 3, 'elenco sem repetição');
    const g = sp2.speakers.map(genderOfName);
    yes(g[0] && g[1] && g[0] !== g[1], `vozes ${sp2.speakers}`);
  }
  yes(names.size >= 40, `só ${names.size} nomes`);
  [...CTX.LISTEN_MALE].forEach(n => eq(genderOfName(n), 'Male', n));
  [...CTX.LISTEN_FEMALE].forEach(n => eq(genderOfName(n), 'Female', n));
});
await t('Spec é determinística e o id bate com o formato aceito pelo áudio', () => {
  eq(core.exerciseSpec(7, 2, 'C1', 'kids'), core.exerciseSpec(7, 2, 'C1', 'kids'));
  const id = core.exerciseSpec(7, 2, 'C1', 'kids').id;
  eq(id, 'xmas_d07_C1_kids_2'); yes(core.BANK_ID_RE.test(id));
  yes(!core.BANK_ID_RE.test('xmas_d25_C1_kids_2')); yes(!core.BANK_ID_RE.test('xmas_d07_C2_kids_2'));
});
await t('Gramática avança no currículo do nível ao longo do desafio', () => {
  const topics = [];
  for (let d = 1; d <= 24; d++) for (let s = 0; s < 3; s++) { const x = core.exerciseSpec(d, s, 'B1', 'work'); if (x.kind === 'grammar') topics.push(x.grammarTopic); }
  yes(new Set(topics).size >= 12, `só ${new Set(topics).size} tópicos`);
});
await t('Prompts: cada tipo traz contexto, elenco e o schema certo; kids proíbe temas adultos', () => {
  for (const [d, s, lvl] of [[1, 0, 'A1'], [1, 1, 'A2'], [1, 2, 'B1'], [2, 0, 'B2'], [2, 1, 'A1'], [2, 1, 'C1']]) {
    const spec = core.exerciseSpec(d, s, lvl, 'kids');
    const req = core.buildRequest(spec);
    yes(req.system.includes(spec.scenario)); yes(req.system.includes('PROIBIDO'));
    yes(req.schema && req.contents.length > 50);
    if (spec.kind === 'listening') yes(req.contents.includes(spec.speakers[0]) && req.contents.includes(spec.speakers[1]));
    if (spec.kind === 'writing') yes(lvl <= 'A2' ? !!req.schema.properties.gapItems : !!req.lengthHint);
  }
});
await t('normalizeContent aceita o bom e recusa o malformado', () => {
  const q = (i) => ({ id: i, question: `Q${i}?`, questionPT: 'q', options: ['a', 'b', 'c', 'd'], correctAnswerIndex: 1, explanation: 'x' });
  const g = core.exerciseSpec(1, 0, 'A1', 'work');
  const out = core.normalizeContent(g, { questions: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(q) }, {});
  eq(out.questions.length, 8);
  eq(core.normalizeContent(g, { questions: [q(1), q(2)] }, {}), null);
  const r = core.exerciseSpec(1, 2, 'A1', 'work');
  eq(core.normalizeContent(r, { questions: [1, 2, 3, 4, 5].map(q), readingText: 'curto' }, {}), null);
  const w = core.exerciseSpec(2, 1, 'A2', 'work');
  const gaps = core.normalizeContent(w, { gapItems: [1, 2, 3, 4, 5].map(i => ({ sentence: `I ___ ${i}`, answer: 'am' })) }, {});
  eq(gaps.gapItems[0].sentence, 'I ____ 1');
  eq(core.fixEscapedText('a<br>b\\nc <b>x</b>'), 'a\nb\nc x');
});

console.log('\n4) Function christmas + award-activity (banco e IA falsos)');
const { db, store } = makeDb();
installFakeAdmin(db, '.');
process.env.GEMINI_API_KEY = 'x';
// IA falsa: devolve um exercício válido para o tipo pedido.
let aiCalls = 0;
{
  const path = require('path');
  const p = require.resolve('@google/genai', { paths: [path.resolve('.')] });
  const q = (i) => ({ id: i, question: `Question ${i}?`, questionPT: 'Pergunta', options: ['w', 'x', 'y', 'z'], correctAnswerIndex: 0, explanation: 'porque sim' });
  class GoogleGenAI {
    constructor() { this.models = { generateContent: async ({ contents, config }) => {
      aiCalls++;
      const props = config.responseSchema.properties;
      const data = { questions: [1, 2, 3, 4, 5, 6, 7, 8].map(q) };
      if (props.readingText) data.readingText = 'A long enough reading text '.repeat(6);
      if (props.listeningScript) data.listeningScript = 'Fiona: hello there, how are you doing today?\nOscar: fine thanks, and you?';
      if (props.gapItems) Object.assign(data, { gapItems: [1, 2, 3, 4, 5, 6].map(i => ({ sentence: `We ____ ${i}`, answer: 'are', alternatives: [], hintPT: 'to be', translationPT: 'nós' })) });
      if (props.writingPrompt) Object.assign(data, { writingPrompt: 'Write an email to your manager explaining the delay and a solution.', writingPromptPT: 'Escreva...' });
      return { text: JSON.stringify(data) };
    } }; }
  }
  require.cache[p] = { id: p, filename: p, loaded: true, exports: { GoogleGenAI, Modality: {} } };
}
globalThis.fetch = async () => ({ ok: true, json: async () => ({}) });
let clock = sp(30 - 29, 10); // 01/12 10:00
const realNow = Date.now;
Date.now = () => clock;
const { handler } = require('./netlify/functions/christmas.js');
const { handler: award } = require('./netlify/functions/award-activity.js');
const call = async (uid, body) => {
  const r = await handler({ httpMethod: 'POST', headers: { authorization: `Bearer ${uid}`, origin: 'https://freedom.app.br' }, body: JSON.stringify(body) });
  return { code: r.statusCode, ...JSON.parse(r.body || '{}') };
};
const finish = async (uid, day, slot, score = 8) => {
  const r = await award({ httpMethod: 'POST', headers: { authorization: `Bearer ${uid}`, origin: 'https://freedom.app.br' }, body: JSON.stringify({ level: 'A1', theme: 'Gramática', topic: 'x', type: 'quiz', score, total: 8, christmas: { day, slot } }) });
  return { code: r.statusCode, ...JSON.parse(r.body || '{}') };
};
const user = (uid, extra = {}) => db.collection('users').doc(uid).set({ userId: uid, username: '@' + uid, userName: uid, fullName: uid + ' Silva', email: uid + '@x.com', gamification: { xp: 0, frBalance: 0 }, ...extra });
await user('ana');
await user('guest', { accessStatus: 'new' });
await user('boss', { isAdmin: true });
await user('blocked', { accessStatus: 'blocked' });

await t('Conta "Não sou aluno" se libera sozinha, só com acesso ao desafio', async () => {
  const r = await call('guest', { action: 'activateGuest' });
  eq([r.code, r.accessType], [200, 'challenge_only']);
  const u = (await db.collection('users').doc('guest').get()).data();
  eq([u.accessStatus, u.accessType, u.guestSignup], ['approved', 'challenge_only', true]);
});
await t('Conta bloqueada pelo admin NÃO se autolibera', async () => {
  eq((await call('blocked', { action: 'activateGuest' })).code, 403);
  eq((await call('blocked', { action: 'status' })).code, 403);
});
await t('Status antes de entrar: joined=false; entrar exige nível e vertente válidos', async () => {
  eq((await call('ana', { action: 'status' })).joined, false);
  eq((await call('ana', { action: 'join', level: 'Z9', theme: 'work' })).code, 400);
  const r = await call('ana', { action: 'join', level: 'A1', theme: 'work' });
  eq([r.code, r.settings], [200, { level: 'A1', theme: 'work' }]);
  eq((await call('guest', { action: 'join', level: 'B1', theme: 'travel' })).code, 200);
  eq((await db.collection('xmas_participants').doc('guest').get()).data().isGuest, true);
});
await t('Exercício do dia: 1º gera (IA), 2º vem do banco; amanhã fica trancado', async () => {
  const before = aiCalls;
  const a = await call('ana', { action: 'exercise', day: 1, slot: 0 });
  eq([a.code, a.cached, a.meta.kind], [200, false, 'grammar']);
  eq(aiCalls, before + 1);
  await user('bia'); await call('bia', { action: 'join', level: 'A1', theme: 'work' });
  const b = await call('bia', { action: 'exercise', day: 1, slot: 0 });
  eq([b.cached, aiCalls], [true, before + 1]);
  eq((await call('ana', { action: 'exercise', day: 2, slot: 0 })).code, 403);
});
await t('Conclusão só vale para exercício aberto pelo servidor; XP só na 1ª vez', async () => {
  const notOpened = await finish('ana', 1, 1);
  eq(notOpened.christmas.saved, false); eq(notOpened.christmas.reason, 'NOT_OPENED');
  const r = await finish('ana', 1, 0);
  eq([r.code, r.christmas.saved, r.christmas.dayDone], [200, true, 1]);
  yes(r.xpGained > 0);
  const again = await finish('ana', 1, 0);
  eq(again.xpGained, 0);
});
await t('Terceiro exercício fecha o dia (dayCompleted=true só uma vez)', async () => {
  await call('ana', { action: 'exercise', day: 1, slot: 1 }); await call('ana', { action: 'exercise', day: 1, slot: 2 });
  eq((await finish('ana', 1, 1)).christmas.dayCompleted, false);
  const r = await finish('ana', 1, 2);
  eq([r.christmas.dayCompleted, r.christmas.status.days[0].state], [true, 'done']);
  eq((await finish('ana', 1, 2)).christmas.dayCompleted, false);
});
await t('Trocar vertente/nível no meio do desafio vale para os próximos exercícios', async () => {
  clock = sp(2, 9);
  eq((await call('ana', { action: 'settings', level: 'C1', theme: 'kids' })).code, 200);
  const r = await call('ana', { action: 'exercise', day: 2, slot: 1 });
  eq([r.meta.level, r.meta.theme, r.meta.kind], ['C1', 'kids', 'writing']);
  yes(r.content.writingPrompt, 'C1 escreve texto livre');
});
await t('Dia 1 da Bia ficou para trás: no dia 2 ela ainda pode fazer (−1 coração)', async () => {
  const s = await call('bia', { action: 'status' });
  eq([s.status.hearts, s.status.playable], [1, [1, 2]]);
  await call('bia', { action: 'exercise', day: 1, slot: 1 });
  eq((await finish('bia', 1, 1)).christmas.saved, true);
  clock = sp(3, 0, 1);
  await call('bia', { action: 'exercise', day: 1, slot: 2 }).then(r => eq(r.code, 403));
});
await t('Stories: até 5 (pendentes + aprovados), admin aprova/recusa e entradas sobem', async () => {
  const img = 'data:image/jpeg;base64,' + 'A'.repeat(2000);
  eq((await call('ana', { action: 'submitStory', image: 'oi' })).code, 400);
  const ids = [];
  for (let i = 0; i < 5; i++) { const r = await call('ana', { action: 'submitStory', image: img }); eq(r.code, 200); ids.push(r.story.id); }
  eq((await call('ana', { action: 'submitStory', image: img })).code, 400, '6º bloqueado');
  eq((await call('ana', { action: 'adminPending' })).code, 403, 'aluno não vê admin');
  eq((await call('boss', { action: 'adminPending' })).pending, 5);
  const list = await call('boss', { action: 'adminStories', status: 'pending' });
  eq(list.stories.length, 5); yes(!('image' in list.stories[0]), 'lista sem imagem');
  eq((await call('boss', { action: 'adminStoryImage', id: ids[0] })).image, img);
  eq((await call('boss', { action: 'adminDecideStory', id: ids[0], approve: true })).status, 'approved');
  eq((await call('boss', { action: 'adminDecideStory', id: ids[1], approve: false, reason: 'Sem marcação' })).status, 'rejected');
  eq((await call('boss', { action: 'adminDecideStory', id: ids[0], approve: true })).code, 400, 'não decide 2x');
  const s = await call('ana', { action: 'status' });
  eq(s.status.stories, 1); eq(s.stories.find(x => x.id === ids[1]).reason, 'Sem marcação');
  eq((await call('ana', { action: 'submitStory', image: img })).code, 200, 'recusado devolve a vaga');
});
await t('Painel: participantes com corações, dias e entradas; pré-geração dispara', async () => {
  const r = await call('boss', { action: 'adminOverview' });
  eq(r.participants.length, 3);
  const ana = r.participants.find(p => p.uid === 'ana');
  eq([ana.daysDone, ana.storiesApproved, ana.entries], [1, 1, 1 + 1]);
  eq(r.perDayTotal, 60);
  eq((await call('boss', { action: 'adminPregen', days: [4, 5] })).days, [4, 5]);
});
await t('Admin abre qualquer dia em modo prévia sem virar participante', async () => {
  const r = await call('boss', { action: 'exercise', day: 20, slot: 0, preview: true, level: 'B2', theme: 'travel' });
  eq([r.code, r.meta.preview, r.meta.day], [200, true, 20]);
  eq((await db.collection('xmas_participants').doc('boss').get()).exists, false);
});

console.log('\n5) Pré-geração (background)');
await t('Gera dias 1-3 em todas as combinações e pula o que já existe', async () => {
  const { signScoped } = require('./netlify/functions/lib/journey-sign.js');
  const { handler: pregen } = require('./netlify/functions/christmas-pregen-background.js');
  const payload = JSON.stringify({ days: [3], allCombos: false, ts: clock });
  const before = aiCalls;
  eq((await pregen({ body: JSON.stringify({ payload, signature: 'forjada' }) })).statusCode, 401);
  eq((await pregen({ body: JSON.stringify({ payload, signature: signScoped('xmas-pregen', payload) }) })).statusCode, 200);
  eq(aiCalls - before, 60);
  const p2 = JSON.stringify({ days: [3], allCombos: false, ts: clock + 1 });
  await pregen({ body: JSON.stringify({ payload: p2, signature: signScoped('xmas-pregen', p2) }) });
  eq(aiCalls - before, 60, 'segunda rodada não gera nada');
  const p3 = JSON.stringify({ days: [6], allCombos: false, ts: clock + 2 });
  const b3 = aiCalls;
  await pregen({ body: JSON.stringify({ payload: p3, signature: signScoped('xmas-pregen', p3) }) });
  eq(aiCalls - b3, 9, 'dia 6: só as 3 combinações com inscritos × 3');
});

Date.now = realNow;
console.log(`\n${ok} ok, ${fail} falhas`);
process.exit(fail ? 1 : 0);
