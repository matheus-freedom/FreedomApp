// ============================================================
// FREEDOMAPP — Vozes por personagem nos áudios de listening
// ------------------------------------------------------------
// Problema que este módulo resolve: os roteiros de listening são
// muitas vezes DIÁLOGOS ("Tom: ...", "Sarah: ..."), mas o TTS era
// chamado com UMA voz só (Kore, feminina) para o texto inteiro —
// personagem homem saía com voz de mulher e os dois personagens
// soavam idênticos.
//
// O Gemini TTS tem um modo multi-speaker: dizemos qual voz usar
// para cada rótulo de personagem e ele alterna sozinho. Este
// módulo faz as três etapas:
//   1) parseSpeakers  — acha os personagens no roteiro;
//   2) genderOfName   — deduz o gênero pelo primeiro nome;
//   3) buildTts       — monta { contents, speechConfig } prontos
//      para ai.models.generateContent (multi-voz quando o roteiro
//      é um diálogo de 2 personagens; voz única caso contrário).
//
// Usado por: journey-audio-background.js (áudio da trilha),
// placement-background.js (áudio do nivelamento) e gemini.js
// (TTS gerado "no navegador" — na verdade nesta function).
// ============================================================

// Versão do formato de áudio (entra no caminho do arquivo no Storage).
// v2 = vozes por personagem (antes: voz única feminina).
// v3 = falas na mesma linha separadas, nomes brasileiros/latinos/
//      internacionais reconhecidos e gênero declarado pela IA. Cada
//      áudio v3 grava a "assinatura" das vozes usadas (audioVoices):
//      se um dia a lista de nomes mudar a voz de alguém, o exercício
//      é regenerado sozinho (ver audioIsCurrent).
const AUDIO_VERSION = 3;

// ── Vozes pré-construídas do Gemini TTS, por gênero e sotaque ──
// A primeira de cada lista é a voz "titular" (a mesma que o app já
// usava no getVoiceName do front); a segunda entra quando o diálogo
// tem DOIS personagens do mesmo gênero — senão soariam iguais de novo.
const VOICES = {
  Female: { American: ["Kore", "Leda"], British: ["Zephyr", "Aoede"] },
  Male: { American: ["Puck", "Charon"], British: ["Fenrir", "Orus"] },
};

// ── Nomes ingleses comuns por gênero ──────────────────────────
// A IA gera diálogos com nomes ingleses corriqueiros; estas listas
// cobrem a imensa maioria. Nome fora das listas não quebra nada:
// o personagem recebe uma voz que CONTRASTA com a do outro.
const LEGACY_MALE = new Set(("james john robert michael david william richard joseph thomas charles " +
  "christopher chris daniel dan danny matthew matt anthony tony mark donald don steven steve paul andrew andy " +
  "joshua josh kenneth ken kevin brian george edward ed eddie ronald ron timothy tim jason jeffrey jeff ryan " +
  "jacob jake gary nicholas nick eric jonathan jon stephen larry justin scott brandon benjamin ben samuel sam " +
  "frank gregory greg raymond ray alexander alex patrick pat jack dennis jerry tyler aaron jose henry adam " +
  "douglas doug nathan nate peter pete zachary zach kyle noah ethan liam mason logan lucas luke jackson " +
  "sebastian carlos luis oliver oscar leo max tom tommy mike jim jimmy bob bobby bill billy dave rick rob joe " +
  "phil philip harry arthur albert bruce carl dylan travis todd shane wayne roy ralph eugene louis marcus " +
  "victor vincent walter fred freddie howard martin keith stanley leonard craig alan sean simon colin ian " +
  "neil derek roger gordon barry trevor nigel graham stuart clive").split(" "));

const LEGACY_FEMALE = new Set(("mary patricia jennifer jenny linda elizabeth liz beth barbara susan sue jessica " +
  "sarah sara karen lisa nancy betty margaret sandra ashley kimberly kim emily donna michelle carol amanda " +
  "dorothy melissa deborah debbie stephanie rebecca becky sharon laura cynthia kathleen amy angela angie " +
  "shirley anna brenda pamela pam emma nicole helen samantha katherine kate katie christine chris tina debra " +
  "rachel carolyn janet catherine cathy maria heather diane ruth julie olivia joyce virginia victoria vicky " +
  "kelly lauren christina joan evelyn judith judy megan cheryl andrea hannah jacqueline jackie martha gloria " +
  "teresa ann anne annie madison alice julia grace sophia sophie chloe zoe ella mia isabella bella ava lily " +
  "charlotte lucy amelia jane clara claire rose ellen wendy tracy paula rita monica erica diana natalie " +
  "vanessa jasmine holly abigail abby audrey brooke caroline daisy eva faith fiona gina irene ivy joanna " +
  "josephine kayla leah molly naomi nina paige penny priscilla ruby stella tessa violet").split(" "));

// "chris" aparece nas duas listas (Christopher/Christine); em caso de
// empate tratamos como desconhecido para não chutar errado.
const AMBIGUOUS = new Set(["chris"]);

// ── Nomes que faltavam (v3) ───────────────────────────────────
// Os prompts sorteiam nomes de origens variadas (lista NAME_POOL em
// geminiService, journey-content, placement e Natal): brasileiros,
// latinos e de vários países. Antes só os ingleses eram reconhecidos —
// "Gustavo" ou "Murilo" caíam no "gênero oposto ao do outro" e saíam
// com voz de mulher. O teste test-tts.mjs confere que TODO nome das
// listas de sorteio está aqui.
const EXTRA_MALE = ("caleb spencer damon jerome wesley preston malik harrison dominic elliot owen miles " +
  "julian gavin connor declan finn hunter isaac levi mitchell russell xavier " +
  // Brasil
  "thiago tiago rafael gustavo bruno vinicius rodrigo fernando caio matheus mateus otavio igor murilo " +
  "joao pedro gabriel felipe filipe enzo davi henrique miguel bernardo heitor renan marcelo leandro luiz " +
  "fabio andre jose ricardo eduardo guilherme leonardo vitor rogerio sergio julio marcos antonio alberto " +
  "roberto paulo renato luciano cristiano diogo fabricio gilberto wagner washington alexandre bento " +
  "lorenzo theo valentim joaquim kaua ronaldo reinaldo edson nelson wellington emerson " +
  // América Latina / hispânicos
  "santiago mateo joaquin camilo emiliano alvaro nicolas esteban andres facundo ignacio tomas hugo diego " +
  "alejandro francisco javier manuel juan pablo raul ramon emilio agustin gonzalo martin rodolfo " +
  "fernan lisandro maximiliano benicio thiago " +
  // Outros países
  "kenji tariq lars yusuf henrik kwame arjun mikael dmitri felix hamid jun emeka soren kai matteo hiroshi " +
  "omar kofi adebayo rohan ravi hassan karim ahmed mohammed muhammad ali ibrahim mustafa sven bjorn erik " +
  "anders nils jens klaus hans jurgen pierre jacques luc francois giovanni marco luca alessandro stefano " +
  "lorenzo takeshi hiro haruto ren sanjay vikram amir reza ivan sergei alexei mikhail nikolai chen wei " +
  "minho taro").split(" ");
const EXTRA_FEMALE = ("harper vivian colette imani delia sloane naomi chloe olivia paige ruby grace " +
  "madeline savannah aubrey avery bianca brianna cassandra eleanor gwen hazel iris june mabel " +
  // Brasil
  "larissa beatriz camila juliana priscila tatiana renata aline leticia sabrina carla ana maria julia " +
  "isabela isabella manuela helena livia luana carolina bruna amanda natalia patricia raquel vitoria " +
  "yasmin lorena giovana giovanna rafaela debora jessica sofia luisa luiza ines thais fernanda luciana " +
  "adriana paula elena marina cecilia valeria vanessa simone silvia sonia tereza teresa regina " +
  "rosana roberta fabiana gabriele daiane jaqueline kelly michele milena nathalia pietra lara heloisa " +
  "ester esther agatha eloa maite mirela " +
  // América Latina / hispânicos
  "valentina lucia ximena daniela paloma mariana rocio gabriela antonella selena carmen isabel pilar " +
  "alejandra andrea guadalupe lupe catalina florencia josefina martina renata soledad marisol " +
  "consuelo amparo dolores mercedes " +
  // Outros países
  "amara ingrid priya freya hana zainab mei aisha elif nadia saoirse yuki astrid chiara leila ananya " +
  "rosa niamh isla fatima agnes noor wanjiru sakura aiko yumi keiko mariko akiko leilani nia zara " +
  "layla yasmin samira amina khadija ayesha sienna greta helga sigrid birgit anja katja olga tatyana " +
  "svetlana natasha irina anastasia mila giulia francesca alessia amelie camille " +
  "margot elodie juliette lucie nadine ingeborg thandiwe ama abena adaeze chioma folake").split(" ");

const MALE_NAMES = new Set([...LEGACY_MALE, ...EXTRA_MALE]);
const FEMALE_NAMES = new Set([...LEGACY_FEMALE, ...EXTRA_FEMALE]);
// Nomes masculinos terminados em "a" (a regra do final, abaixo,
// os chamaria de femininos) e femininos terminados em "o".
const MALE_ENDING_A = new Set(["luca", "joshua", "nikita", "sasha", "ezra", "elijah", "isaiah", "jonah", "noah", "micah", "mustafa"]);
const FEMALE_ENDING_O = new Set(["rocio", "consuelo", "amparo", "socorro", "rosario", "carmo", "margo"]);

const firstName = (name) => String(name || "").trim().toLowerCase()
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .split(/[\s.'-]+/)[0];

const genderOfName = (name) => {
  const first = firstName(name);
  if (!first || AMBIGUOUS.has(first)) return null;
  if (MALE_NAMES.has(first)) return "Male";
  if (FEMALE_NAMES.has(first)) return "Female";
  // Último recurso, para nomes inventados pela IA fora das listas:
  // em português, espanhol e italiano, "-a" quase sempre é feminino
  // e "-o"/"-os" masculino (Murilo, Delia, Marcelo, Fabiola...).
  if (MALE_ENDING_A.has(first)) return "Male";
  if (FEMALE_ENDING_O.has(first)) return "Female";
  if (first.length >= 3 && /a$/.test(first)) return "Female";
  if (first.length >= 3 && /(o|os)$/.test(first)) return "Male";
  return null;
};

// Gênero declarado pela IA ({ name, gender: "male"|"female" }) vale
// mais que qualquer lista: resolve nomes de dois gêneros (Kai, Noor)
// e nomes que nenhuma lista prevê.
const declaredGender = (speakers, label) => {
  if (!Array.isArray(speakers)) return null;
  const alvo = firstName(label);
  for (const s of speakers) {
    if (!s || typeof s !== "object") continue;
    if (firstName(s.name) !== alvo) continue;
    const g = String(s.gender || "").toLowerCase();
    if (g === "male" || g === "m" || g === "masculino") return "Male";
    if (g === "female" || g === "f" || g === "feminino") return "Female";
  }
  return null;
};

// ── Rótulo de fala: "Nome: texto" ─────────────────────────────
// Letras com acento contam (Otávio, Lucía, Joaquín) — antes o rótulo
// só aceitava A-Z e "Otávio:" não era reconhecido.
const LABEL = String.raw`\p{Lu}[\p{L}'’.-]*(?: \p{Lu}[\p{L}'’.-]*){0,2}`;
const LINE_LABEL = new RegExp(String.raw`^(${LABEL}):\s+\S`, "u");

// ── Uma fala por linha ────────────────────────────────────────
// A IA às vezes devolve o diálogo INTEIRO numa linha só:
//   "Murilo: Welcome to Recife! I am Murilo. Delia: Hi! I am Delia."
// Lido assim, só o primeiro personagem era encontrado e o áudio saía
// com uma voz. Aqui quebramos a linha antes de cada rótulo que:
//   - aparece 2+ vezes no roteiro, ou
//   - é um personagem declarado pela IA,
// e só quando o rótulo vem depois de fim de frase (". ! ? …" ou aspas).
// Também tira negrito de markdown ("**Tom:**" → "Tom:").
const normalizeDialogue = (script, speakers) => {
  let text = String(script || "").replace(/\r\n?/g, "\n");
  text = text.replace(new RegExp(String.raw`\*{1,2}(${LABEL})\*{0,2}\s*:\s*\*{0,2}\s*`, "gu"), "$1: ");
  text = text.replace(new RegExp(String.raw`\*{1,2}(${LABEL}):\*{1,2}\s*`, "gu"), "$1: ");
  const declarados = new Set((Array.isArray(speakers) ? speakers : []).map(s => firstName(s && s.name)).filter(Boolean));
  const achar = new RegExp(String.raw`(^|[.!?…"”')\]]\s+|\n\s*)(${LABEL}):\s+(?=\S)`, "gu");
  const contagem = new Map();
  for (const m of text.matchAll(achar)) contagem.set(m[2], (contagem.get(m[2]) || 0) + 1);
  const valem = new Set([...contagem.entries()]
    .filter(([label, n]) => n >= 2 || declarados.has(firstName(label)))
    .map(([label]) => label));
  if (valem.size < 2) return text.trim();
  const quebrar = new RegExp(String.raw`([.!?…"”')\]])[ \t]+(${LABEL}):\s+(?=\S)`, "gu");
  text = text.replace(quebrar, (tudo, fim, label) => valem.has(label) ? `${fim}\n${label}: ` : tudo);
  return text.split("\n").map(l => l.trim()).filter((l, i, arr) => l || (i > 0 && arr[i - 1])).join("\n").trim();
};

// ── Extrai os personagens do roteiro ──────────────────────────
// Uma "fala" é uma linha no formato "Nome: texto". Devolve os rótulos
// na ordem de primeira aparição, com a contagem de falas de cada um.
const parseSpeakers = (script) => {
  const counts = new Map();
  for (const raw of String(script || "").split(/\n/)) {
    const m = raw.trim().match(LINE_LABEL);
    if (!m) continue;
    const label = m[1].trim();
    if (label.length > 30) continue;
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  return [...counts.entries()].map(([speaker, lines]) => ({ speaker, lines }));
};

// ── Decide a voz de cada personagem ───────────────────────────
// Gênero de cada um, na ordem: declarado pela IA → listas de nomes →
// final do nome. Sem pista nenhuma: gênero OPOSTO ao do outro
// personagem (para não soarem iguais); dois sem pista → feminino e
// masculino. Dois do MESMO gênero → segunda voz do mesmo gênero.
const assignVoices = (speakers, accent, declared) => {
  const acc = accent === "British" ? "British" : "American";
  const g1 = declaredGender(declared, speakers[0].speaker) || genderOfName(speakers[0].speaker);
  const g2 = declaredGender(declared, speakers[1].speaker) || genderOfName(speakers[1].speaker);
  const gender1 = g1 || (g2 ? (g2 === "Male" ? "Female" : "Male") : "Female");
  const gender2 = g2 || (gender1 === "Male" ? "Female" : "Male");
  const voice1 = VOICES[gender1][acc][0];
  const voice2 = gender2 === gender1 ? VOICES[gender2][acc][1] : VOICES[gender2][acc][0];
  return [
    { speaker: speakers[0].speaker, voiceName: voice1 },
    { speaker: speakers[1].speaker, voiceName: voice2 },
  ];
};

const signatureOf = (multi, voices, fallbackVoice) =>
  multi ? `multi:${voices.map(v => `${v.speaker}=${v.voiceName}`).join("|")}` : `single:${fallbackVoice}`;

// ── Monta a chamada de TTS pronta ─────────────────────────────
// Multi-voz só quando o roteiro tem EXATAMENTE 2 personagens (limite
// do modo multi-speaker do Gemini). Qualquer outra coisa — narração,
// anúncio, mini-podcast, 3+ vozes — segue com a voz única de sempre
// (fallbackVoice). `speakers` é a lista que a IA declara junto com o
// roteiro ([{ name, gender }]); exercícios antigos não têm.
const buildTts = (script, { accent = "American", fallbackVoice = "Kore", speakers = null } = {}) => {
  const text = normalizeDialogue(script, speakers);
  const found = parseSpeakers(text);
  // Proteção contra falso positivo: "Visit: ..." ou "Note: ..." no
  // começo da linha também casam com o formato "Nome: fala". Um
  // diálogo de verdade alterna falas (2+ por personagem), usa nomes
  // reconhecíveis ou foi declarado pela IA.
  const known = (label) => declaredGender(speakers, label) !== null || genderOfName(label) !== null;
  const looksLikeDialogue = found.length === 2 &&
    ((found[0].lines >= 2 && found[1].lines >= 2) || known(found[0].speaker) || known(found[1].speaker));
  if (!looksLikeDialogue) {
    return {
      multi: false,
      text,
      signature: signatureOf(false, null, fallbackVoice),
      contents: [{ parts: [{ text }] }],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: fallbackVoice } } },
    };
  }
  const assigned = assignVoices(found, accent, speakers);
  return {
    multi: true,
    text,
    speakers: assigned,
    signature: signatureOf(true, assigned, fallbackVoice),
    // O prefixo segue o formato recomendado na documentação do modo
    // multi-speaker; ele é tratado como instrução, não é lido no áudio.
    contents: [{ parts: [{ text: `TTS the following conversation between ${assigned[0].speaker} and ${assigned[1].speaker}:\n${text}` }] }],
    speechConfig: {
      multiSpeakerVoiceConfig: {
        speakerVoiceConfigs: assigned.map(({ speaker, voiceName }) => ({
          speaker,
          voiceConfig: { prebuiltVoiceConfig: { voiceName } },
        })),
      },
    },
  };
};

// ── Como o código ANTERIOR (v2) teria escolhido as vozes ──────
// Cópia fiel da lógica antiga (uma fala por linha, só A-Z, só nomes
// ingleses). Serve para descobrir, sem ouvir nada, se um áudio v2 já
// gravado saiu com as vozes erradas: se a assinatura antiga for
// diferente da nova, o exercício é regenerado.
const legacySignature = (script, { accent = "American", fallbackVoice = "Kore" } = {}) => {
  const counts = new Map();
  for (const raw of String(script || "").split(/\n/)) {
    const m = raw.trim().match(/^([A-Z][A-Za-z'.-]*(?: [A-Z][A-Za-z'.-]*){0,2}):\s+\S/);
    if (!m) continue;
    const label = m[1].trim();
    if (label.length > 30) continue;
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  const sp = [...counts.entries()].map(([speaker, lines]) => ({ speaker, lines }));
  const oldGender = (name) => {
    const first = String(name || "").trim().toLowerCase().split(/[\s.'-]+/)[0];
    if (!first || AMBIGUOUS.has(first)) return null;
    if (LEGACY_MALE.has(first)) return "Male";
    if (LEGACY_FEMALE.has(first)) return "Female";
    return null;
  };
  const dialogue = sp.length === 2 &&
    ((sp[0].lines >= 2 && sp[1].lines >= 2) || oldGender(sp[0].speaker) !== null || oldGender(sp[1].speaker) !== null);
  if (!dialogue) return signatureOf(false, null, fallbackVoice);
  const acc = accent === "British" ? "British" : "American";
  const g1 = oldGender(sp[0].speaker), g2 = oldGender(sp[1].speaker);
  const gender1 = g1 || (g2 ? (g2 === "Male" ? "Female" : "Male") : "Female");
  const gender2 = g2 || (gender1 === "Male" ? "Female" : "Male");
  const v1 = VOICES[gender1][acc][0];
  const v2 = gender2 === gender1 ? VOICES[gender2][acc][1] : VOICES[gender2][acc][0];
  return signatureOf(true, [{ speaker: sp[0].speaker, voiceName: v1 }, { speaker: sp[1].speaker, voiceName: v2 }], fallbackVoice);
};

// ── O áudio gravado no banco ainda está certo? ────────────────
// Recebe o documento do banco (journey_bank / xmas_bank). Falso quando:
//   - não há áudio, ou ele é da v1 (voz única para tudo);
//   - as vozes com que foi gravado (audioVoices; nos v2, calculadas
//     pela lógica antiga) diferem das que a lógica atual escolheria.
const BANK_TTS = { accent: "American", fallbackVoice: "Kore" };
const audioIsCurrent = (doc) => {
  const content = (doc && doc.content) || {};
  if (!content.audioUrl || !content.listeningScript) return false;
  if ((doc.audioVersion || 1) < 2) return false;
  const now = buildTts(content.listeningScript, { ...BANK_TTS, speakers: content.speakers }).signature;
  const before = doc.audioVoices || legacySignature(content.listeningScript, BANK_TTS);
  return before === now;
};

// Sotaque implícito na voz única escolhida pelo aluno no front —
// permite ao gemini.js manter o par de vozes coerente com o sotaque.
const accentOfVoice = (voiceName) =>
  ["Fenrir", "Zephyr", "Orus", "Aoede"].includes(voiceName) ? "British" : "American";

// Lista de personagens declarada pela IA, limpa: no máximo 4, nome
// curto, gênero male/female. Usada antes de gravar no banco.
const cleanSpeakers = (list) => {
  if (!Array.isArray(list)) return [];
  return list
    .filter(s => s && typeof s.name === "string" && s.name.trim() && s.name.length <= 30)
    .map(s => ({ name: s.name.trim(), gender: String(s.gender || "").toLowerCase() === "male" ? "male" : String(s.gender || "").toLowerCase() === "female" ? "female" : "" }))
    .filter(s => s.gender)
    .slice(0, 4);
};

module.exports = { AUDIO_VERSION, BANK_TTS, parseSpeakers, normalizeDialogue, genderOfName, assignVoices, buildTts, legacySignature, audioIsCurrent, accentOfVoice, cleanSpeakers, VOICES };
