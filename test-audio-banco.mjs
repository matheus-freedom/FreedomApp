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

// ── Login falso (admin, para não passar pela contagem diária) ──
const base = require('./netlify/functions/lib/server-base.js');
base.hasFirebaseEnv = () => true;
base.initFirebase = () => ({ db: {}, auth: {} });
base.requireUser = async () => ({ uid: 'u1', user: { isAdmin: true } });

const { handler } = require('./netlify/functions/gemini.js');
const banco = require('./netlify/functions/lib/tts-banco.js');
const pedir = async (payload) => {
  const r = await handler({ httpMethod: 'POST', headers: { origin: 'https://freedom.app.br' }, body: JSON.stringify({ action: 'generateAudio', payload }) });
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

console.log('\n== Telas usam o banco ==');
{
  const ler = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  check('Quiz (palavra e listening) usa audioDoTexto', (ler('./components/QuizScreen.tsx').match(/audioDoTexto\(/g) || []).length === 2);
  check('Fred explica usa audioDoTexto', ler('./components/FredLessonScreen.tsx').includes('audioDoTexto('));
  check('Vocabulário usa audioDoTexto quando não há voz em inglês no aparelho', ler('./v2/vocab/VocabLessonScreen.tsx').includes('audioDoTexto('));
}

console.log(`\n${pass} passaram, ${fail} falharam`);
process.exit(fail === 0 ? 0 : 1);
