// Testes do banco de áudios (pedido do Matheus, 01/01/2027):
// o mesmo texto com a mesma voz é gerado uma vez e depois vem do Storage.
// Roda com: node test-audio-banco.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);

let pass = 0, fail = 0;
const check = (nome, ok, extra = '') => { if (ok) { pass++; console.log(`  ok   ${nome}`); } else { fail++; console.log(`  FALHOU ${nome} ${extra}`); } };

process.env.GEMINI_API_KEY = 'chave-de-teste';
process.env.FIREBASE_PROJECT_ID = 'freedomapp-teste';
process.env.FIREBASE_CLIENT_EMAIL = 'e';
process.env.FIREBASE_PRIVATE_KEY = 'k';

// ── Storage falso ──
const arquivos = new Map();
let salvos = 0, baixados = 0, storageFora = false;
const bucketFalso = (name) => ({
  name,
  file: (path) => ({
    exists: async () => { if (storageFora) throw new Error('fora'); return [arquivos.has(`${name}/${path}`)]; },
    download: async () => { baixados++; return [arquivos.get(`${name}/${path}`).buf]; },
    save: async (buf, opts) => { if (storageFora) throw new Error('fora'); salvos++; arquivos.set(`${name}/${path}`, { buf, opts }); },
  }),
});
require.cache[require.resolve('firebase-admin/storage')] = { id: 'st', filename: 'st', loaded: true, exports: { getStorage: () => ({ bucket: bucketFalso }) } };

// ── Gemini falso: devolve 1 segundo de "áudio" ──
let geracoes = 0;
const PCM = Buffer.alloc(48000, 7);
require.cache[require.resolve('@google/genai')] = { id: 'g', filename: 'g', loaded: true, exports: {
  Modality: { AUDIO: 'AUDIO' },
  GoogleGenAI: class { constructor() { this.models = { generateContent: async () => { geracoes++; return { candidates: [{ content: { parts: [{ inlineData: { data: PCM.toString('base64') } }] } }] }; } }; this.chats = {}; } },
} };

// ── Firestore mínimo (ai_usage) com incremento, e login falso ──
const FV = { increment: (n) => ({ __inc: n }) };
const uso = {};
const aplicar = (alvo, v) => { for (const [k, x] of Object.entries(v)) { if (x && x.__inc !== undefined) alvo[k] = (alvo[k] || 0) + x.__inc; else if (x && typeof x === 'object' && !Array.isArray(x)) { alvo[k] = alvo[k] || {}; aplicar(alvo[k], x); } else alvo[k] = x; } };
const dbFalso = { collection: (n) => ({ doc: (id) => ({
  get: async () => ({ exists: !!uso[id], data: () => JSON.parse(JSON.stringify(uso[id] || {})) }),
  set: async (v) => { uso[id] = uso[id] || {}; aplicar(uso[id], v); },
}) }) };
let quem = { uid: 'u1', user: { isAdmin: true } };
const base = require('./netlify/functions/lib/server-base.js');
base.hasFirebaseEnv = () => true;
base.initFirebase = () => ({ db: dbFalso, auth: {} });
base.requireUser = async () => quem;
base.FieldValue = FV;

const { handler } = require('./netlify/functions/gemini.js');
const banco = require('./netlify/functions/lib/tts-banco.js');
const pedir = async (payload, action = 'generateAudio') => {
  const r = await handler({ httpMethod: 'POST', headers: { origin: 'https://freedom.app.br' }, body: JSON.stringify({ action, payload }) });
  return { status: r.statusCode, body: JSON.parse(r.body) };
};

console.log('\n== Chave do áudio ==');
{
  const a = banco.chaveDoAudio({ text: ' Hello! ', voiceName: 'Kore', speakers: [{ name: 'Ana', gender: 'female' }, { name: 'Bob', gender: 'male' }] });
  const b = banco.chaveDoAudio({ text: 'Hello!', voiceName: 'Kore', speakers: [{ name: 'BOB', gender: 'Male' }, { name: 'ana', gender: 'female' }] });
  const c = banco.chaveDoAudio({ text: 'Hello!', voiceName: 'Puck', speakers: [] });
  check('Espaços nas pontas, ordem e maiúsculas dos personagens não mudam a chave', a === b);
  check('Outra voz dá outra chave', a !== c);
  check('Caminho no Storage: tts_banco/v1/<2 letras>/<chave>.wav', banco.caminhoDoAudio(a) === `tts_banco/v1/${a.slice(0, 2)}/${a}.wav`);
}

console.log('\n== O app calcula a mesma chave do servidor ==');
{
  const { transformSync } = require('esbuild');
  const js = transformSync(readFileSync(new URL('./services/ttsChave.ts', import.meta.url), 'utf8'), { loader: 'ts', format: 'cjs' }).code;
  const mod = { exports: {} };
  new Function('module', 'exports', js)(mod, mod.exports);
  const casos = [
    ['Good morning, class.', 'Kore', []],
    ['Olivia: Hi!\nDylan: Hey, how are you?', 'Fenrir', [{ name: 'Olivia', gender: 'female' }, { name: 'Dylan', gender: 'male' }]],
    ['  palavra  ', 'Zephyr', null],
  ];
  let iguais = true;
  for (const [t, v, s] of casos) {
    const app = await mod.exports.chaveDoAudio(t, v, s);
    const srv = banco.chaveDoAudio({ text: t, voiceName: v, speakers: s });
    if (app !== srv) { iguais = false; console.log('   diferente:', t, app, srv); }
  }
  check('services/ttsChave.ts e lib/tts-banco.js dão a mesma chave', iguais);
  check('Mesma versão nos dois lados', mod.exports.TTS_BANCO_VERSAO === banco.VERSAO);
}

console.log('\n== Primeiro clique: gera, guarda e devolve o endereço ==');
const pedido = { text: 'Can you help me, please?', voiceName: 'Kore', speakers: [], banco: true };
{
  const r = await pedir(pedido);
  const chave = banco.chaveDoAudio(pedido);
  const guardado = arquivos.get(`freedomapp-teste.firebasestorage.app/${banco.caminhoDoAudio(chave)}`);
  check('Gerou uma vez', geracoes === 1);
  check('Guardou o WAV no Storage (cabeçalho de 44 bytes + áudio)', salvos === 1 && guardado && guardado.buf.length === PCM.length + 44 && guardado.buf.toString('ascii', 0, 4) === 'RIFF');
  check('Arquivo público, audio/wav e cache de um ano', guardado && guardado.opts.public === true && guardado.opts.metadata.contentType === 'audio/wav' && /max-age=31536000/.test(guardado.opts.metadata.cacheControl));
  check('Resposta com o endereço e sem o áudio em base64', r.status === 200 && r.body.audioUrl === `https://storage.googleapis.com/freedomapp-teste.firebasestorage.app/${banco.caminhoDoAudio(chave)}` && !r.body.audioData, JSON.stringify(r.body).slice(0, 200));
}

console.log('\n== Cliques seguintes: vem do banco, sem gerar ==');
{
  const r = await pedir(pedido);
  check('Não gerou de novo', geracoes === 1);
  check('Devolve o mesmo endereço, marcado como do banco', r.body.audioUrl && r.body.doBanco === true);
  const r2 = await pedir({ ...pedido, text: '  Can you help me, please?  ' });
  check('Mesmo texto com espaços também vem do banco', geracoes === 1 && r2.body.doBanco === true);
}

console.log('\n== Aba antiga (sem banco: true) ==');
{
  const r = await pedir({ text: 'Can you help me, please?', voiceName: 'Kore', speakers: [] });
  check('Recebe o áudio em base64 tirado do arquivo, sem gerar', geracoes === 1 && baixados === 1 && r.body.audioData === PCM.toString('base64'));
}

console.log('\n== Storage fora do ar ==');
{
  storageFora = true;
  const erroOriginal = console.error; console.error = () => {};
  const r = await pedir({ text: 'Storage off', voiceName: 'Kore', speakers: [], banco: true });
  console.error = erroOriginal;
  check('O aluno ouve do mesmo jeito (base64), sem endereço', r.status === 200 && r.body.audioData && !r.body.audioUrl, JSON.stringify(r.body).slice(0, 120));
  storageFora = false;
}

console.log('\n== Teto diário por aluno, por tipo de pedido ==');
{
  quem = { uid: 'aluno1', user: { isAdmin: false, accessStatus: 'approved' } };
  let r;
  for (let i = 0; i < 80; i++) r = await pedir({ text: `frase ${i % 3}`, voiceName: 'Kore', speakers: [], banco: true }, 'generateAudio');
  check('80 áudios passam (teto de áudio é 300)', r.status === 200);
  for (let i = 0; i < 80; i++) { r = await pedir({ word: 'house' }, 'translate'); }
  check('Tradução conta separado do áudio', uso[Object.keys(uso).find(k => k.startsWith('aluno1_'))].porTipo.translate === 80);
  const dia = Object.keys(uso).find(k => k.startsWith('aluno1_'));
  uso[dia].porTipo.generateContent = 80;
  r = await pedir({ contents: 'x' }, 'generateContent');
  check('81º exercício do dia: 429 com aviso claro', r.status === 429 && /limite de exercícios/.test(r.body.error), JSON.stringify(r.body));
  r = await pedir({ word: 'car' }, 'translate');
  check('Com o teto de exercícios cheio, tradução continua funcionando', r.status !== 429);
  uso[dia].porTipo.chat = 150;
  r = await pedir({ history: [], message: 'oi' }, 'chat');
  check('Chat tem teto próprio (150 por dia)', r.status === 429 && /Fred já conversou/.test(r.body.error));
  quem = { uid: 'adm', user: { isAdmin: true } };
  r = await pedir({ text: 'admin', voiceName: 'Kore', speakers: [], banco: true });
  check('Admin não conta nem tem teto', r.status === 200 && !Object.keys(uso).some(k => k.startsWith('adm_')));
}

console.log('\n== Telas usam o banco ==');
{
  const ler = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  check('Quiz (palavra e listening) usa audioDoTexto', (ler('./components/QuizScreen.tsx').match(/audioDoTexto\(/g) || []).length === 2);
  check('Fred explica usa audioDoTexto', ler('./components/FredLessonScreen.tsx').includes('audioDoTexto('));
  const vocab = ler('./v2/vocab/VocabLessonScreen.tsx');
  const corpoOuvir = vocab.slice(vocab.indexOf('const ouvir = async'), vocab.indexOf('// Frase com a palavra trocada'));
  check('Vocabulário usa a voz da Freedom primeiro e a do aparelho só de reserva', corpoOuvir.indexOf('vozFreedom(') >= 0 && corpoOuvir.indexOf('vozFreedom(') < corpoOuvir.indexOf('vozDoAparelho('));
  check('Vocabulário prepara o áudio da palavra atual e da próxima', /aula\.palavras\[pag\.i \+ 1\]/.test(vocab));
  const svc = ler('./services/geminiService.ts');
  check('Pedido de áudio em andamento é reaproveitado (não gera duas vezes)', svc.includes('audioEmAndamento.get(chave)'));
}

console.log(`\n${pass} passaram, ${fail} falharam`);
process.exit(fail === 0 ? 0 : 1);
