// ============================================================
// FREEDOMAPP — lib/christmas-core
// ------------------------------------------------------------
// Regras do Christmas Challenge (01/12 a 24/12), do lado do
// SERVIDOR. Tudo aqui é função pura (recebe "agora" como parâmetro)
// para poder ser testado sem relógio de verdade — ver
// test-christmas.mjs.
//
// Regras decididas pelo Matheus (30/11/2026):
//   • 3 exercícios por dia, liberados das 00:00 às 23:59 (horário de
//     Brasília). Não dá para adiantar dias futuros.
//   • Perdeu o prazo do dia → perde 1 coração e ganha +24h para fazer
//     aquele dia. Não fez nem nas +24h → perde mais 1 coração e o dia
//     fecha para sempre.
//   • 2 corações. A 3ª perda de prazo elimina do sorteio — mas a
//     pessoa continua podendo fazer os exercícios até o fim.
//   • Quem entra depois de 01/12: os dias que já passaram contam como
//     prazo perdido (a regra é igual para todos).
//   • Sorteio: quem termina sem ser eliminado entra 1 vez + 1 por
//     story aprovado (no máximo 5 stories → 6 entradas).
// ============================================================

const CURRICULUM = require("./journey-curriculum.json");
const CTX = require("./christmas-contexts");

const TOTAL_DAYS = 24;
const SLOTS_PER_DAY = 3;
const HEARTS = 2;
const MAX_STORIES = 5;
const DAY_MS = 24 * 60 * 60 * 1000;
// 01/12/2026 00:00 em Brasília (UTC-3, sem horário de verão desde
// 2019) = 01/12/2026 03:00 UTC.
const START_MS = Date.UTC(2026, 11, 1, 3, 0, 0);

const LEVELS = ["A1", "A2", "B1", "B2", "C1"];
const KINDS = ["grammar", "vocabulary", "reading", "listening", "writing"];
const THEMES = {
  work: { label: "Inglês para o trabalho", journey: "business" },
  travel: { label: "Inglês para viagens", journey: "traveler" },
  general: { label: "Inglês geral", journey: "freedom" },
  kids: { label: "Inglês para crianças", journey: "young" },
};
const THEME_IDS = Object.keys(THEMES);

// ── Calendário ────────────────────────────────────────────────
const dayStart = (d) => START_MS + (d - 1) * DAY_MS;
const dayEnd = (d) => dayStart(d + 1);            // prazo "normal"
const graceEnd = (d) => dayStart(d + 2);          // prazo com as +24h
// Número do dia do desafio em que "agora" cai: 0 ou menos = antes de
// começar; 1..24 = dia do desafio; 25 = dia extra (só para o dia 24
// atrasado); 26+ = acabou.
const dayNumberAt = (now) => Math.floor((now - START_MS) / DAY_MS) + 1;

// ── Que exercícios cada dia tem ───────────────────────────────
// Os 5 tipos giram em sequência (gramática, vocabulário, leitura,
// áudio, escrita, gramática...) — 3 por dia. Assim cada dia mistura
// habilidades diferentes e, nos 24 dias, cada tipo aparece 14 ou 15
// vezes.
const kindOf = (day, slot) => KINDS[(SLOTS_PER_DAY * (day - 1) + slot) % KINDS.length];
const dayPlan = (day) => Array.from({ length: SLOTS_PER_DAY }, (_, slot) => kindOf(day, slot));

// Quantas vezes esse tipo já apareceu ANTES desta posição (para ir
// avançando no currículo: 1ª gramática do desafio = 1º tópico, 2ª =
// 2º tópico...).
const occurrenceOf = (day, slot) => {
  const kind = kindOf(day, slot);
  const global = SLOTS_PER_DAY * (day - 1) + slot;
  let n = 0;
  for (let g = 0; g < global; g++) if (KINDS[g % KINDS.length] === kind) n++;
  return n;
};

const isValidDay = (d) => Number.isInteger(d) && d >= 1 && d <= TOTAL_DAYS;
const isValidSlot = (s) => Number.isInteger(s) && s >= 0 && s < SLOTS_PER_DAY;
const isValidLevel = (l) => LEVELS.includes(l);
const isValidTheme = (t) => THEME_IDS.includes(t);

const bankIdOf = (day, level, theme, slot) => `xmas_d${String(day).padStart(2, "0")}_${level}_${theme}_${slot}`;
const BANK_ID_RE = /^xmas_d(0[1-9]|1\d|2[0-4])_(A1|A2|B1|B2|C1)_(work|travel|general|kids)_[0-2]$/;

// ── Especificação de UM exercício (sem IA) ────────────────────
// Determinística: o mesmo (dia, slot, nível, vertente) sempre dá o
// mesmo cenário, elenco, gênero e tópico. É o que deixa o exercício
// ser gerado uma vez e servido igual para todos.
const pickRot = (list, i) => list[((i % list.length) + list.length) % list.length];
const themeShift = { work: 0, travel: 17, general: 31, kids: 44 };

const exerciseSpec = (day, slot, level, theme) => {
  const kind = kindOf(day, slot);
  const global = SLOTS_PER_DAY * (day - 1) + slot;
  const occ = occurrenceOf(day, slot);
  const shift = themeShift[theme] || 0;
  const journeyId = THEMES[theme].journey;
  const grammarList = CURRICULUM.grammar[level];
  const vocabList = CURRICULUM.journeys[journeyId].vocab[level];
  const isKids = theme === "kids";
  // Passo 11 sobre 60 cenários (primos entre si): os 60 aparecem antes
  // de qualquer repetição, e dias vizinhos caem em cenários distantes.
  const scenario = pickRot(CTX.SCENARIOS[theme], global * 11 + shift);
  const castStart = global * 13 + shift * 3;
  const cast = [0, 1, 2].map(k => pickRot(CTX.NAMES, castStart + k * 23));
  const speakers = [pickRot(CTX.LISTEN_FEMALE, global * 5 + shift), pickRot(CTX.LISTEN_MALE, global * 3 + shift)];
  if (global % 2) speakers.reverse();
  const g = isKids ? "kids" : "default";
  return {
    id: bankIdOf(day, level, theme, slot),
    day, slot, level, theme, kind,
    grammarTopic: pickRot(grammarList, occ * 2 + (shift % 3)),
    vocabTheme: pickRot(vocabList, occ * 3 + global + shift),
    scenario, cast, speakers,
    genre: pickRot(CTX.READING_GENRES[g], global * 3 + shift),
    listeningFormat: pickRot(CTX.LISTENING_FORMATS[g], global * 5 + shift),
    writingTask: pickRot(CTX.WRITING_TASKS[g], global * 7 + shift),
  };
};

// ── Situação do participante ──────────────────────────────────
// participant.days = { "<dia>": { slots: { "<slot>": { at, pct } } } }
const completedAtOf = (participant, d) => {
  const slots = participant?.days?.[String(d)]?.slots || {};
  let last = 0;
  for (let s = 0; s < SLOTS_PER_DAY; s++) {
    const at = slots[String(s)]?.at;
    if (!at) return null;
    last = Math.max(last, at);
  }
  return last;
};
const doneCountOf = (participant, d) => {
  const slots = participant?.days?.[String(d)]?.slots || {};
  let n = 0;
  for (let s = 0; s < SLOTS_PER_DAY; s++) if (slots[String(s)]?.at) n++;
  return n;
};

// Estado de cada dia:
//   locked  — ainda não chegou;
//   open    — é hoje (ainda no prazo);
//   done    — feito dentro do dia;
//   late    — feito nas +24h (custou 1 coração);
//   grace   — prazo do dia acabou, está nas +24h (já custou 1 coração);
//   missed  — nem nas +24h (custou 2 corações; fechado).
const dayStateAt = (participant, d, now) => {
  const doneAt = completedAtOf(participant, d);
  if (now < dayStart(d)) return { state: "locked", penalty: 0 };
  if (doneAt && doneAt < dayEnd(d)) return { state: "done", penalty: 0 };
  if (now < dayEnd(d)) return { state: "open", penalty: 0 };
  if (doneAt && doneAt < graceEnd(d)) return { state: "late", penalty: 1 };
  if (now < graceEnd(d)) return { state: "grace", penalty: 1 };
  return { state: "missed", penalty: 2 };
};

const approvedStoriesOf = (participant) => Math.min(MAX_STORIES, participant?.storiesApproved || 0);

const computeStatus = (participant, now) => {
  const days = [];
  let misses = 0, daysDone = 0;
  for (let d = 1; d <= TOTAL_DAYS; d++) {
    const st = dayStateAt(participant, d, now);
    misses += st.penalty;
    if (st.state === "done" || st.state === "late") daysDone++;
    const slots = participant?.days?.[String(d)]?.slots || {};
    const slotsDone = [0, 1, 2].filter(s => slots[String(s)]?.at);
    days.push({ day: d, state: st.state, done: slotsDone.length, slotsDone, plan: dayPlan(d) });
  }
  const today = dayNumberAt(now);
  const eliminated = misses > HEARTS;
  const finished = now >= graceEnd(TOTAL_DAYS);
  const stories = approvedStoriesOf(participant);
  // "Pode fazer agora": o dia de hoje e, se houver, o dia anterior
  // ainda nas +24h.
  const playable = days.filter(x => x.state === "open" || x.state === "grace").map(x => x.day);
  return {
    today, startMs: START_MS, totalDays: TOTAL_DAYS,
    misses, hearts: Math.max(0, HEARTS - misses), maxHearts: HEARTS,
    eliminated, finished, daysDone, playable, days,
    stories, maxStories: MAX_STORIES,
    // Entradas no sorteio (se terminar sem ser eliminado).
    entries: eliminated ? 0 : 1 + stories,
    eligible: finished && !eliminated,
  };
};

// Pode registrar a conclusão deste (dia, slot) agora?
const canPlayDay = (participant, day, now) => {
  if (!isValidDay(day)) return false;
  const st = dayStateAt(participant, day, now).state;
  return st === "open" || st === "grace";
};

// Pode ABRIR o exercício deste dia? Além dos dias jogáveis, dias já
// concluídos podem ser reabertos para revisar (sem mudar nada).
const canOpenDay = (participant, day, now) => {
  if (!isValidDay(day)) return false;
  const st = dayStateAt(participant, day, now).state;
  return st === "open" || st === "grace" || st === "done" || st === "late";
};

// ── Prompts ───────────────────────────────────────────────────
const QUESTIONS = 8;
const GAP_ITEMS = 6;

const QUESTION_SCHEMA = {
  type: "ARRAY",
  items: {
    type: "OBJECT",
    properties: {
      id: { type: "INTEGER" }, question: { type: "STRING" }, questionPT: { type: "STRING" },
      options: { type: "ARRAY", items: { type: "STRING" } }, correctAnswerIndex: { type: "INTEGER" }, explanation: { type: "STRING" },
    },
    required: ["id", "question", "questionPT", "options", "correctAnswerIndex", "explanation"],
  },
};
const SCHEMAS = {
  quiz: { type: "OBJECT", properties: { questions: QUESTION_SCHEMA }, required: ["questions"] },
  reading: { type: "OBJECT", properties: { readingText: { type: "STRING" }, questions: QUESTION_SCHEMA }, required: ["readingText", "questions"] },
  listening: { type: "OBJECT", properties: { listeningScript: { type: "STRING" }, questions: QUESTION_SCHEMA }, required: ["listeningScript", "questions"] },
  gap: {
    type: "OBJECT",
    properties: {
      gapItems: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            id: { type: "INTEGER" }, sentence: { type: "STRING" }, answer: { type: "STRING" },
            alternatives: { type: "ARRAY", items: { type: "STRING" } }, hintPT: { type: "STRING" }, translationPT: { type: "STRING" },
          },
          required: ["id", "sentence", "answer", "alternatives", "hintPT", "translationPT"],
        },
      },
    },
    required: ["gapItems"],
  },
  writing: { type: "OBJECT", properties: { writingPrompt: { type: "STRING" }, writingPromptPT: { type: "STRING" } }, required: ["writingPrompt", "writingPromptPT"] },
};

const AUDIENCE = {
  work: "Adultos brasileiros que usam (ou vão usar) inglês no trabalho. Contextos profissionais REAIS e variados — não só escritório: saúde, indústria, turismo, tecnologia, artes, agro, serviços.",
  travel: "Adultos brasileiros que querem viajar. Situações reais de viagem no mundo todo, incluindo imprevistos.",
  general: "Público adulto geral. Vida real, cultura, sociedade, curiosidades, ciência, relações entre pessoas.",
  kids: "CRIANÇAS de 7 a 12 anos. Frases curtas e alegres, situações do mundo infantil. PROIBIDO: violência, sustos fortes, romance, álcool, dinheiro como tema central, marcas, celebridades. Mesmo nos níveis B2/C1, o mundo do texto continua infantil (só a língua fica mais rica).",
};

const LEVEL_NOTES = {
  A1: "frases muito curtas, presente simples e vocabulário do dia a dia",
  A2: "frases curtas, passado simples e futuro básico, vocabulário frequente",
  B1: "parágrafos simples, conectores comuns, alguma opinião",
  B2: "textos mais longos, nuances, conectores variados, phrasal verbs",
  C1: "linguagem rica e idiomática, estruturas complexas, ironia e inferência",
};

const buildRequest = (spec) => {
  const { level, theme, kind, scenario, cast, speakers, grammarTopic, vocabTheme, genre, listeningFormat, writingTask } = spec;
  const sys = `Você é professor-autor da Freedom, escola brasileira de inglês, e está escrevendo o CHRISTMAS CHALLENGE: um desafio de 24 dias com 3 exercícios por dia.
PÚBLICO: ${AUDIENCE[theme]}
NÍVEL CEFR ${level}: ${LEVEL_NOTES[level]}. Vocabulário e estruturas estritamente deste nível.
CONTEXTO OBRIGATÓRIO DESTE EXERCÍCIO: ${scenario}.
- Use esse contexto de verdade (lugar, situação e pessoas), não um contexto genérico. Não mude a cidade/país.
- Personagens (quando houver): ${cast.join(", ")}. PROIBIDO usar: ${CTX.BANNED_NAMES.join(", ")}.
- NÃO transforme o exercício em tema de Natal: o desafio acontece em dezembro, mas o conteúdo segue o contexto acima.
REGRAS DE QUALIDADE:
- Enunciados e opções em INGLÊS; "questionPT" é a tradução do enunciado; "explanation" em PORTUGUÊS BRASILEIRO, curta, explicando POR QUE a certa está certa.
- Exatamente 4 opções, uma única correta, distratores plausíveis (erros típicos de brasileiros).
- Nunca repita a mesma frase-base em duas questões. Nada de markdown, nada de HTML.`;

  if (kind === "grammar") return {
    schema: SCHEMAS.quiz, system: sys,
    contents: `Crie ${QUESTIONS} questões de múltipla escolha sobre o tópico gramatical "${grammarTopic}" (nível ${level}). TODAS as frases se passam no contexto obrigatório e formam uma pequena história contínua. Varie o formato: completar a frase, escolher a forma correta, achar o erro, resposta natural a uma fala. Comece fácil e termine com 2 questões desafiadoras.`,
  };
  if (kind === "vocabulary") return {
    schema: SCHEMAS.quiz, system: sys,
    contents: `Crie ${QUESTIONS} questões de múltipla escolha de VOCABULÁRIO para nível ${level}. Use palavras e expressões que fazem sentido no contexto obrigatório, misturadas ao tema "${vocabTheme}". Misture: significado em contexto, palavra que completa a frase, collocation, sinônimo/antônimo e expressão usada numa fala. Não repita a mesma palavra-alvo.`,
  };
  if (kind === "reading") {
    const words = { A1: "80 a 120", A2: "120 a 170", B1: "170 a 230", B2: "230 a 300", C1: "300 a 380" }[level];
    return {
      schema: SCHEMAS.reading, system: sys,
      contents: `Escreva ${genre} em inglês, com ${words} palavras, nível ${level}, passado no contexto obrigatório. Tenha detalhes concretos (nomes, horários, números, lugares) para as perguntas. Separe parágrafos com linha em branco. Depois crie ${QUESTIONS} questões de interpretação de múltipla escolha: 5 sobre o conteúdo (incluindo 1 de inferência), 2 sobre vocabulário do texto e 1 sobre a intenção/tom do texto.`,
    };
  }
  if (kind === "listening") {
    const words = { A1: "60 a 90", A2: "90 a 130", B1: "130 a 180", B2: "180 a 230", C1: "230 a 290" }[level];
    return {
      schema: SCHEMAS.listening, system: sys,
      contents: `Escreva o ROTEIRO de um áudio em inglês no formato: ${listeningFormat}. ${words} palavras, nível ${level}, passado no contexto obrigatório. Ele será lido por vozes sintéticas: use só texto corrido ou falas no formato "Nome: fala" no começo da linha, sem rubricas entre parênteses nem efeitos sonoros. Se houver DUAS pessoas falando, elas se chamam EXATAMENTE ${speakers[0]} e ${speakers[1]} (só esses dois nomes como rótulo das falas). Depois crie ${QUESTIONS} questões de compreensão auditiva de múltipla escolha (detalhes específicos, ideia geral, inferência e 1 sobre uma expressão usada no áudio).`,
    };
  }
  // writing
  if (level === "A1" || level === "A2") return {
    schema: SCHEMAS.gap, system: sys,
    contents: `Crie ${GAP_ITEMS} frases em inglês, nível ${level}, que juntas contam uma mini-história no contexto obrigatório. Cada frase tem EXATAMENTE UMA lacuna marcada por "____" (resposta de 1 a 3 palavras) que treina "${grammarTopic}" ou vocabulário de "${vocabTheme}". "answer" é a forma mais natural; "alternatives" traz outras formas corretas (contrações, variantes) ou lista vazia; "hintPT" é uma dica curta em português SEM entregar a resposta; "translationPT" é a tradução da frase completa.`,
  };
  const length = { B1: "4 a 6 frases (50 a 80 palavras)", B2: "um parágrafo de 90 a 130 palavras", C1: "um texto de 150 a 200 palavras" }[level];
  return {
    schema: SCHEMAS.writing, system: sys,
    contents: `Crie UMA tarefa de escrita para nível ${level}: o aluno deve escrever ${writingTask}, dentro do contexto obrigatório (o aluno assume um papel concreto nessa situação). Peça ${length}. O enunciado ("writingPrompt", em inglês) deve dar a situação, quem vai ler o texto e 2 ou 3 pontos que precisam aparecer. "writingPromptPT" é a tradução fiel. Nada de markdown.`,
    lengthHint: `Escreva ${length}.`,
  };
};

// ── Validação/normalização do que a IA devolveu ───────────────
const fixEscapedText = (v) => {
  if (typeof v === "string") return v.replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n").replace(/\\r/g, "\n").replace(/\\t/g, " ")
    .replace(/<br\s*\/?>/gi, "\n").replace(/<\/?(b|i|p|span|div|strong|em)[^>]*>/gi, "").replace(/&nbsp;/g, " ");
  if (Array.isArray(v)) return v.map(fixEscapedText);
  if (v && typeof v === "object") { const o = {}; for (const k of Object.keys(v)) o[k] = fixEscapedText(v[k]); return o; }
  return v;
};

const parseLoose = (text) => {
  let clean = String(text || "").replace(/```json|```/g, "").trim();
  try { return fixEscapedText(JSON.parse(clean)); } catch { /* tenta reparar */ }
  const a = clean.indexOf("{"), b = clean.lastIndexOf("}");
  if (a >= 0 && b > a) clean = clean.slice(a, b + 1);
  return fixEscapedText(JSON.parse(clean.replace(/,\s*([}\]])/g, "$1")));
};

const validQuestions = (qs) => Array.isArray(qs) && qs.length >= 5 && qs.every(q =>
  q && typeof q.question === "string" && Array.isArray(q.options) && q.options.length === 4 &&
  q.options.every(o => typeof o === "string" && o.trim()) &&
  Number.isInteger(q.correctAnswerIndex) && q.correctAnswerIndex >= 0 && q.correctAnswerIndex < 4);

// shuffle: função que recebe uma questão e devolve com as opções
// embaralhadas (lib/shuffle.js). Injetada para os testes.
const normalizeContent = (spec, data, req, shuffle = (q) => q) => {
  if (!data || typeof data !== "object") return null;
  const { kind, level } = spec;
  if (kind === "writing" && (level === "A1" || level === "A2")) {
    const GAP = /(_{2,}|—{2,}|–{2,})/;
    const items = Array.isArray(data.gapItems)
      ? data.gapItems.filter(g => g && typeof g.sentence === "string" && GAP.test(g.sentence) && typeof g.answer === "string" && g.answer.trim())
      : [];
    if (items.length < 4) return null;
    return {
      questions: [],
      gapItems: items.slice(0, GAP_ITEMS + 2).map((g, i) => ({
        id: i + 1, sentence: g.sentence.trim().replace(GAP, "____"), answer: g.answer.trim(),
        alternatives: Array.isArray(g.alternatives) ? g.alternatives.map(a => String(a).trim()).filter(Boolean) : [],
        hintPT: g.hintPT || "", translationPT: g.translationPT || "",
      })),
    };
  }
  if (kind === "writing") {
    if (typeof data.writingPrompt !== "string" || data.writingPrompt.trim().length < 30) return null;
    return { questions: [], writingPrompt: data.writingPrompt.trim(), writingPromptPT: data.writingPromptPT || "", writingLengthHint: req.lengthHint };
  }
  if (!validQuestions(data.questions)) return null;
  const out = {
    questions: data.questions.slice(0, QUESTIONS).map((q, i) => shuffle({
      id: i + 1, question: q.question, questionPT: q.questionPT || "", options: q.options,
      correctAnswerIndex: q.correctAnswerIndex, explanation: q.explanation || "",
    })),
  };
  if (kind === "reading") {
    if (typeof data.readingText !== "string" || data.readingText.trim().length < 80) return null;
    out.readingText = data.readingText.trim();
  }
  if (kind === "listening") {
    if (typeof data.listeningScript !== "string" || data.listeningScript.trim().length < 60) return null;
    out.listeningScript = data.listeningScript.trim();
  }
  return out;
};

// Rótulo que aparece na tela e no histórico ("Christmas Challenge ·
// Dia 3 · Leitura").
const KIND_LABEL = { grammar: "Gramática", vocabulary: "Vocabulário", reading: "Leitura", listening: "Áudio", writing: "Escrita" };
const topicLabelOf = (spec) => {
  const base = `Christmas Challenge · Dia ${spec.day}`;
  if (spec.kind === "grammar") return `${base} · ${spec.grammarTopic}`;
  if (spec.kind === "vocabulary") return `${base} · ${spec.vocabTheme}`;
  return `${base} · ${KIND_LABEL[spec.kind]}`;
};

module.exports = {
  TOTAL_DAYS, SLOTS_PER_DAY, HEARTS, MAX_STORIES, DAY_MS, START_MS, LEVELS, KINDS, THEMES, THEME_IDS, KIND_LABEL,
  dayStart, dayEnd, graceEnd, dayNumberAt, kindOf, dayPlan, occurrenceOf,
  isValidDay, isValidSlot, isValidLevel, isValidTheme, bankIdOf, BANK_ID_RE,
  exerciseSpec, completedAtOf, doneCountOf, dayStateAt, computeStatus, canPlayDay, canOpenDay,
  buildRequest, normalizeContent, parseLoose, fixEscapedText, validQuestions, topicLabelOf,
};
