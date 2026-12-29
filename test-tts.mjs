// ============================================================
// Testes das vozes por personagem no listening (sem rede, sem IA).
// Roda com:  node test-tts.mjs
// ============================================================

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const T = require('./netlify/functions/lib/tts-speakers.js');

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`  ✅ ${name}`); }
  else { fail++; console.log(`  ❌ ${name} ${extra}`); }
};

const DIALOGO = `Tom: Hi Sarah! Are you coming to the family dinner?
Sarah: Yes, I am. My sister is coming too.
Tom: Great! My brother is bringing the cake.
Sarah: That is wonderful.`;

console.log('\n── Detecção de personagens ──');
let sp = T.parseSpeakers(DIALOGO);
check('Acha os 2 personagens do diálogo', sp.length === 2 && sp[0].speaker === 'Tom' && sp[1].speaker === 'Sarah', JSON.stringify(sp));
check('Conta as falas de cada um', sp[0].lines === 2 && sp[1].lines === 2);
check('Monólogo não tem personagens', T.parseSpeakers('Welcome to our podcast about family. Today we talk about...').length === 0);
check('"Visit:"/"Note:" com 1 linha cada não viram diálogo',
  T.buildTts('Visit: https://example.com for info.\nNote: our shop opens at nine.', { fallbackVoice: 'Kore' }).multi === false);
check('Rótulo minúsculo não vira personagem', T.parseSpeakers('note: this is not a speaker\nTom: hello\nAnna: hi').length === 2);

console.log('\n── Gênero pelo nome ──');
check('Tom é masculino', T.genderOfName('Tom') === 'Male');
check('Sarah é feminino', T.genderOfName('Sarah') === 'Female');
check('Nome composto usa o primeiro nome (Mary Jane)', T.genderOfName('Mary Jane') === 'Female');
check('Nome desconhecido devolve null', T.genderOfName('Zorblax') === null);
check('"Chris" (ambíguo) devolve null', T.genderOfName('Chris') === null);

console.log('\n── Atribuição de vozes ──');
const two = (a, b) => T.assignVoices([{ speaker: a, lines: 2 }, { speaker: b, lines: 2 }], 'American');
let v = two('Tom', 'Sarah');
check('Homem ganha voz masculina (Puck)', v[0].voiceName === 'Puck', JSON.stringify(v));
check('Mulher ganha voz feminina (Kore)', v[1].voiceName === 'Kore', JSON.stringify(v));
v = two('Sarah', 'Emma');
check('Duas mulheres ganham vozes DIFERENTES', v[0].voiceName !== v[1].voiceName && v[0].voiceName === 'Kore' && v[1].voiceName === 'Leda', JSON.stringify(v));
v = two('Tom', 'David');
check('Dois homens ganham vozes DIFERENTES', v[0].voiceName !== v[1].voiceName && v[0].voiceName === 'Puck' && v[1].voiceName === 'Charon', JSON.stringify(v));
v = two('Zorblax', 'Sarah');
check('Desconhecido + mulher → desconhecido vira homem', v[0].voiceName === 'Puck' && v[1].voiceName === 'Kore', JSON.stringify(v));
v = two('Tom', 'Zorblax');
check('Homem + desconhecido → desconhecido vira mulher', v[0].voiceName === 'Puck' && v[1].voiceName === 'Kore', JSON.stringify(v));
v = two('Zorblax', 'Blipnar');
check('Dois desconhecidos → vozes de gêneros opostos', v[0].voiceName === 'Kore' && v[1].voiceName === 'Puck', JSON.stringify(v));
v = T.assignVoices([{ speaker: 'Tom', lines: 2 }, { speaker: 'Sarah', lines: 2 }], 'British');
check('Sotaque britânico usa o par Fenrir/Zephyr', v[0].voiceName === 'Fenrir' && v[1].voiceName === 'Zephyr', JSON.stringify(v));

console.log('\n── Montagem da chamada de TTS ──');
let t = T.buildTts(DIALOGO, { accent: 'American', fallbackVoice: 'Kore' });
check('Diálogo de 2 vira multi-speaker', t.multi === true);
check('speechConfig traz as 2 vozes', t.speechConfig.multiSpeakerVoiceConfig?.speakerVoiceConfigs?.length === 2);
check('Cada personagem aponta para sua voz',
  t.speechConfig.multiSpeakerVoiceConfig.speakerVoiceConfigs[0].speaker === 'Tom' &&
  t.speechConfig.multiSpeakerVoiceConfig.speakerVoiceConfigs[0].voiceConfig.prebuiltVoiceConfig.voiceName === 'Puck' &&
  t.speechConfig.multiSpeakerVoiceConfig.speakerVoiceConfigs[1].voiceConfig.prebuiltVoiceConfig.voiceName === 'Kore');
check('Instrução de conversa vem antes do roteiro', t.contents[0].parts[0].text.startsWith('TTS the following conversation between Tom and Sarah:'));
check('O roteiro completo segue no texto', t.contents[0].parts[0].text.includes('family dinner'));

t = T.buildTts('Welcome to our podcast. Today we talk about jobs and work.', { accent: 'American', fallbackVoice: 'Kore' });
check('Monólogo continua com voz única (fallback)', t.multi === false && t.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName === 'Kore');
check('Monólogo é lido sem prefixo de instrução', t.contents[0].parts[0].text.startsWith('Welcome to our podcast'));

t = T.buildTts('word', { accent: 'American', fallbackVoice: 'Puck' });
check('Palavra solta (tradução) mantém a voz pedida', t.multi === false && t.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName === 'Puck');

const tres = `Anna: hi\nTom: hello\nDavid: hey\nAnna: ok`;
t = T.buildTts(tres, { accent: 'American', fallbackVoice: 'Kore' });
check('3+ personagens caem no fallback de voz única (limite do Gemini)', t.multi === false);

console.log('\n── Sotaque implícito na voz do aluno ──');
check('Fenrir/Zephyr → British', T.accentOfVoice('Fenrir') === 'British' && T.accentOfVoice('Zephyr') === 'British');
check('Puck/Kore → American', T.accentOfVoice('Puck') === 'American' && T.accentOfVoice('Kore') === 'American');

console.log('\n── Versão do áudio ──');
check('AUDIO_VERSION é 3 (caminho novo para os áudios regenerados)', T.AUDIO_VERSION === 3);


console.log('\n── v3: diálogo numa linha só, nomes de vários países, gênero declarado ──');
const UMA_LINHA = 'Murilo: Welcome to Recife! I am Murilo. Delia: Hi! I am Delia. I love this beach. Murilo: Thank you! How old are you, Delia? Delia: I am twenty-five years old. And you? Murilo: I am thirty-one.';
let n = T.normalizeDialogue(UMA_LINHA);
check('Diálogo numa linha vira uma fala por linha', n.split('\n').length === 5 && n.split('\n')[1].startsWith('Delia:'), JSON.stringify(n));
let b = T.buildTts(UMA_LINHA, { fallbackVoice: 'Kore' });
check('Diálogo numa linha sai com 2 vozes (o bug do Murilo e da Delia)', b.multi && b.signature === 'multi:Murilo=Puck|Delia=Kore', b.signature);
check('A lógica antiga lia esse diálogo com voz única', T.legacySignature(UMA_LINHA) === 'single:Kore');
b = T.buildTts('Dylan: Hi Gustavo! Are you in Boston? Gustavo: No, I am in a library in Brazil. Dylan: Cool! Gustavo: Yes, it is quiet.', { fallbackVoice: 'Kore' });
check('Dylan e Gustavo: dois homens, duas vozes masculinas diferentes', b.signature === 'multi:Dylan=Puck|Gustavo=Charon', b.signature);
check('Nome com acento vira personagem (Otávio, Lucía)', T.buildTts('Otávio: Hi there!\nLucía: Hello!').signature === 'multi:Otávio=Puck|Lucía=Kore');
check('Negrito de markdown é limpo (**Tom:**)', T.normalizeDialogue('**Tom:** Hi!\n**Emma:** Hello!') === 'Tom: Hi!\nEmma: Hello!', JSON.stringify(T.normalizeDialogue('**Tom:** Hi!\n**Emma:** Hello!')));
check('Gênero declarado pela IA vale mais que o nome (Kai e Noor)',
  T.buildTts('Kai: Hi!\nNoor: Hello!', { speakers: [{ name: 'Kai', gender: 'male' }, { name: 'Noor', gender: 'female' }] }).signature === 'multi:Kai=Puck|Noor=Kore');
check('Declaração contrária ao nome também vale (Jordan mulher)',
  T.buildTts('Jordan: Hi!\nTom: Hello!', { speakers: [{ name: 'Jordan', gender: 'female' }, { name: 'Tom', gender: 'male' }] }).signature === 'multi:Jordan=Kore|Tom=Puck');
check('Nome fora das listas: final -o masculino, -a feminino (Marcelino, Fabiola)',
  T.genderOfName('Marcelino') === 'Male' && T.genderOfName('Fabiola') === 'Female');
check('Exceções do final: Luca masculino, Rocío feminino', T.genderOfName('Luca') === 'Male' && T.genderOfName('Rocío') === 'Female');
check('"Note:" e "Visit:" no meio de um anúncio continuam voz única',
  T.buildTts('Welcome to the museum. Note: the café closes at five. Visit: our shop on the first floor.').multi === false);
check('Monólogo com hora "Time: 9" não vira diálogo', T.buildTts('Hello everyone. Time: nine o\'clock. Place: the main hall.').multi === false);
check('cleanSpeakers descarta gênero inválido e limita a 4',
  T.cleanSpeakers([{ name: 'A', gender: 'x' }, { name: 'Tom', gender: 'MALE' }, 'lixo', { name: 'Ana', gender: 'female' }]).length === 2);

console.log('\n── v3: quais áudios do banco precisam ser regenerados ──');
const doc = (script, extra = {}) => ({ audioVersion: 2, content: { audioUrl: 'https://x/a.wav', listeningScript: script }, ...extra });
check('Áudio v2 do diálogo numa linha é regenerado', T.audioIsCurrent(doc(UMA_LINHA)) === false);
check('Áudio v2 certo (Tom/Sarah, uma fala por linha) NÃO é regenerado', T.audioIsCurrent(doc(DIALOGO)) === true);
check('Narração v2 (voz única) NÃO é regenerada', T.audioIsCurrent(doc('Welcome to our podcast. Today we talk about food and family traditions in many countries.')) === true);
check('Áudio v2 com Gustavo (antes voz de mulher) é regenerado',
  T.audioIsCurrent(doc('Tom: Hi Gustavo!\nGustavo: Hi Tom!\nTom: How are you?\nGustavo: Fine.')) === false);
check('Áudio v3 com as vozes certas gravadas não é regenerado',
  T.audioIsCurrent({ audioVersion: 3, audioVoices: 'multi:Murilo=Puck|Delia=Kore', content: { audioUrl: 'u', listeningScript: UMA_LINHA } }) === true);
check('Sem audioUrl ou v1: regenera', T.audioIsCurrent(doc(DIALOGO, { content: { listeningScript: DIALOGO } })) === false && T.audioIsCurrent({ audioVersion: 1, content: { audioUrl: 'u', listeningScript: DIALOGO } }) === false);

console.log('\n── v3: todo nome sorteado pelos prompts tem gênero conhecido ──');
import { readFileSync } from 'node:fs';
const pools = ['services/geminiService.ts', 'netlify/functions/journey-content.js', 'netlify/functions/placement-background.js', 'netlify/functions/lib/christmas-contexts.js'];
for (const f of pools) {
  const src = readFileSync(f, 'utf8');
  const m = src.match(/NAME_POOL\s*=\s*\[([\s\S]*?)\];/) || src.match(/NAMES?\s*=\s*\[([\s\S]*?)\];/);
  const nomes = m ? [...m[1].matchAll(/['"]([^'"]+)['"]/g)].map(x => x[1]) : [];
  const sem = nomes.filter(x => !T.genderOfName(x));
  check(`${f}: ${nomes.length} nomes, todos com gênero`, nomes.length > 30 && sem.length === 0, sem.join(', '));
}

console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} passaram, ${fail} falharam\n`);
process.exit(fail === 0 ? 0 : 1);
