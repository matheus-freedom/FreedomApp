// ============================================================
// FREEDOMAPP — Fred explica: VOCABULÁRIO (núcleo compartilhado)
// ------------------------------------------------------------
// Uma aula de vocabulário para cada tema de vocabulário das Seasons
// (journey-curriculum.json → journeys[jornada].vocab[nível]). São 4
// jornadas × 117 temas = 468, mas 461 diferentes: o mesmo tema no
// mesmo nível (ex.: "Hotels" no Traveler e no Freedom) usa a mesma
// aula. Id no banco: V_{nível}_{slug do tema}, para não colidir com
// as aulas de gramática (fred_lessons usa {nível}_{slug}).
//
// Como a gramática: cada aula é gerada UMA vez (no primeiro aluno que
// abre) e guardada em fred_vocab/{id}; todos os outros abrem na hora.
// A Freedom A1 usa as palavras do piloto (lib/vocab-piloto.json), já
// com figura; a IA escreve só o gancho, as combinações e o quiz.
// Figura: só das que existem (mais de 400) (lib/vocab-figuras.json). A IA pode
// escolher uma da lista e, se não escolher, a palavra igual ao nome
// da figura ganha a figura. Palavra abstrata fica sem figura (cartão
// de texto no app), de propósito.
// ============================================================

const CURRICULUM = require("./journey-curriculum.json");
const FIGURAS = require("./vocab-figuras.json");
const PILOTO = require("./vocab-piloto.json");
const { shuffleQuestion } = require("./shuffle");
const { slugify, fixEscapedText, MODELS } = require("./fred-core");

const LEVELS = ["A1", "A2", "B1", "B2", "C1"];
const JOURNEYS = ["freedom", "business", "young", "traveler"];
const VOCAB_XP = 40;
const VOCAB_PASS_PCT = 60;

const vocabId = (level, theme) => `V_${level}_${slugify(theme)}`;

// ── Catálogo ───────────────────────────────────────────────────
// [{ id, level, theme, journeys: [{ journey, step }] }], na ordem das
// Seasons. `step` é o stepNumber (1..N) em que o tema aparece na trilha.
const buildVocabCatalog = () => {
  const porId = new Map();
  for (const journey of JOURNEYS) {
    const vocab = CURRICULUM.journeys?.[journey]?.vocab || {};
    for (const level of LEVELS) {
      const grammar = CURRICULUM.grammar[level] || [];
      const lista = vocab[level] || [];
      // Mesma regra do buildSeasonNodes: o Step i usa vocab[i % tamanho].
      grammar.forEach((_, i) => {
        const theme = lista.length ? lista[i % lista.length] : null;
        if (!theme) return;
        const id = vocabId(level, theme);
        if (!porId.has(id)) porId.set(id, { id, level, theme, journeys: [] });
        const e = porId.get(id);
        if (!e.journeys.some((j) => j.journey === journey)) e.journeys.push({ journey, step: i + 1 });
      });
    }
  }
  return [...porId.values()];
};

const VOCAB_CATALOG = buildVocabCatalog();
const VOCAB_BY_ID = new Map(VOCAB_CATALOG.map((e) => [e.id, e]));
const resolveVocab = ({ id }) => (typeof id === "string" && VOCAB_BY_ID.has(id) ? VOCAB_BY_ID.get(id) : null);

// ── Piloto (Freedom A1, com figuras) ───────────────────────────
const PILOTO_POR_ID = new Map((PILOTO.temas || []).map((t) => [vocabId(PILOTO.nivel || "A1", t.nome), t]));
const pilotoDe = (entry) => PILOTO_POR_ID.get(entry.id) || null;

// ── Figuras ────────────────────────────────────────────────────
const FIG_IDS = new Set(FIGURAS.map((f) => f.id));
const limpa = (s) => String(s || "").toLowerCase().trim().replace(/^(a|an|the|to)\s+/, "").replace(/[.!?]+$/, "");
const FIG_POR_PALAVRA = new Map();
for (const f of FIGURAS) for (const w of f.en) { const k = limpa(w); if (!FIG_POR_PALAVRA.has(k)) FIG_POR_PALAVRA.set(k, f.id); }
const figuraDaPalavra = (en) => FIG_POR_PALAVRA.get(limpa(en)) || null;
const LISTA_FIGURAS = FIGURAS.map((f) => `${f.id}: ${f.en.join(", ")}`).join("\n");

// Quem são os alunos de cada jornada (o tom e os exemplos mudam).
const PUBLICO = {
  freedom: "adultos e adolescentes, dia a dia, cultura, trabalho e lazer",
  business: "adultos no trabalho: escritório, reuniões, clientes, e-mails",
  young: "crianças e adolescentes de 7 a 17 anos: escola, amigos, games, esportes, animais",
  traveler: "quem vai viajar, estudar ou morar fora: aeroporto, hotel, restaurante, cidade",
};
const QUANTAS = { A1: "12 a 14", A2: "12 a 14", B1: "10 a 12", B2: "10 a 12", C1: "10 a 12" };

// ── Prompt ─────────────────────────────────────────────────────
const buildVocabPrompt = (entry) => {
  const piloto = pilotoDe(entry);
  const publico = entry.journeys.map((j) => `- ${j.journey}: ${PUBLICO[j.journey] || ""}`).join("\n");
  const palavrasPiloto = piloto
    ? `\nAS PALAVRAS JÁ ESTÃO ESCOLHIDAS. Use exatamente estas, nesta ordem, sem trocar nem acrescentar (copie en, pt e ex como estão):\n${piloto.palavras.map((p) => `- ${p.en} = ${p.pt} | ${p.ex}`).join("\n")}\n`
    : "";
  return `Escreva a AULA DE VOCABULÁRIO do "Fred explica" sobre o tema: "${entry.theme}" — nível CEFR ${entry.level}.

QUEM VAI USAR (o tema aparece nestas jornadas do app)
${publico}
Escolha palavras e exemplos que sirvam para todos esses públicos. Se houver crianças, nada de bebida alcoólica, violência ou namoro.
${palavrasPiloto}
O QUE A AULA TEM
- "pt": o nome do tema em português (curto).
- "hook": uma situação real do tema, em 2 frases, em português, na voz do Fred, que mostre para que servem essas palavras.
- "palavras": ${piloto ? piloto.palavras.length : QUANTAS[entry.level]} palavras ou expressões do nível ${entry.level}, as mais úteis na conversa sobre o tema. Para cada uma:
  - "en": a palavra ou expressão em inglês (substantivo sem artigo; verbo na forma básica, sem "to").
  - "pt": a tradução mais comum no Brasil (curta).
  - "ex": uma frase de exemplo em inglês, natural, do nível ${entry.level}, que USE a palavra exatamente como escrita em "en". Frases diferentes entre si.
  - "dica": só quando houver um erro típico de brasileiro, um falso amigo ou uma diferença importante. Uma frase em português. Nos outros casos, string vazia.
  - "img": o id de uma figura da lista abaixo SÓ se ela mostrar exatamente essa palavra. Na dúvida, ou para palavras abstratas, string vazia.
  - Entre duas palavras igualmente úteis para o tema, prefira a que tem figura na lista: o aluno aprende melhor com a imagem.
- "combinacoes": de 3 a 6 combinações que caem na conversa com essas palavras ("make a decision", não "do a decision"), cada uma com "en" e "pt". Se o nível for A1, pode ser lista vazia.
- "falsosAmigos": de 0 a 3 falsos amigos do tema, quando existirem, cada um com "en", "pareceMas" (o que o brasileiro acha que é) e "significa".
- "finalQuiz": 5 questões de múltipla escolha com 4 opções, sobre as palavras desta aula (significado, uso na frase, combinação certa). "question" e "explanation" em português; as opções podem ser em inglês. Uma única opção certa, sem ambiguidade.

FIGURAS DISPONÍVEIS (id: o que mostram)
${LISTA_FIGURAS}

REGRAS DE QUALIDADE
- Inglês impecável: estas frases serão lidas por centenas de alunos.
- Nada de palavra repetida, nada de palavra rara ou fora do nível.
- Tom do Fred: leve, claro, sem exagero.`;
};

// ── Schema JSON ────────────────────────────────────────────────
const QUIZ_ITEM = {
  type: "OBJECT",
  properties: {
    question: { type: "STRING" },
    options: { type: "ARRAY", items: { type: "STRING" } },
    correctIndex: { type: "INTEGER" },
    explanation: { type: "STRING" },
  },
  required: ["question", "options", "correctIndex", "explanation"],
};
const VOCAB_SCHEMA = {
  type: "OBJECT",
  properties: {
    pt: { type: "STRING" },
    hook: { type: "STRING" },
    palavras: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { en: { type: "STRING" }, pt: { type: "STRING" }, ex: { type: "STRING" }, dica: { type: "STRING" }, img: { type: "STRING" } },
        required: ["en", "pt", "ex", "dica", "img"],
      },
    },
    combinacoes: {
      type: "ARRAY",
      items: { type: "OBJECT", properties: { en: { type: "STRING" }, pt: { type: "STRING" } }, required: ["en", "pt"] },
    },
    falsosAmigos: {
      type: "ARRAY",
      items: { type: "OBJECT", properties: { en: { type: "STRING" }, pareceMas: { type: "STRING" }, significa: { type: "STRING" } }, required: ["en", "pareceMas", "significa"] },
    },
    finalQuiz: { type: "ARRAY", items: QUIZ_ITEM },
  },
  required: ["pt", "hook", "palavras", "combinacoes", "falsosAmigos", "finalQuiz"],
};

// ── Validação e normalização ──────────────────────────────────
const str = (v) => (typeof v === "string" ? v.trim() : "");

const normalizeQuiz = (q) => {
  if (!q || typeof q !== "object") return null;
  const question = str(q.question);
  const options = Array.isArray(q.options) ? q.options.map((o) => str(o)).filter(Boolean) : [];
  const idx = Number(q.correctIndex);
  if (question.length < 5 || options.length !== 4 || !Number.isInteger(idx) || idx < 0 || idx > 3) return null;
  if (new Set(options.map((o) => o.toLowerCase())).size !== 4) return null;
  return shuffleQuestion({ question, options, correctIndex: idx, explanation: str(q.explanation) });
};

// A frase de exemplo precisa mostrar a palavra (o app destaca e faz a
// lacuna do "Complete a frase" com ela). Aceita a forma com -s/-ed/-ing.
const fraseUsa = (ex, en) => {
  const base = limpa(en).split(" ")[0].slice(0, Math.max(3, limpa(en).length - 2));
  return base.length >= 2 && ex.toLowerCase().includes(base);
};

const normalizeVocabLesson = (raw, entry) => {
  const data = fixEscapedText(raw);
  if (!data || typeof data !== "object") return null;
  const piloto = entry ? pilotoDe(entry) : null;

  const hook = str(data.hook);
  if (hook.length < 20) return null;

  let palavras;
  if (piloto) {
    // Freedom A1: as palavras (com figura, cor e rótulo) vêm do piloto,
    // nunca da IA — a figura foi escolhida à mão.
    palavras = piloto.palavras.map((p) => {
      const o = { en: p.en, pt: p.pt, ex: p.ex, img: p.img || null };
      if (p.dica) o.dica = p.dica;
      if (p.cor) o.cor = p.cor;
      if (p.rotulo) o.rotulo = p.rotulo;
      return o;
    });
  } else {
    const vistas = new Set();
    palavras = (Array.isArray(data.palavras) ? data.palavras : [])
      .map((p) => {
        const en = str(p?.en), pt = str(p?.pt), ex = str(p?.ex);
        if (!en || !pt || ex.length < 8 || en.length > 40 || !fraseUsa(ex, en)) return null;
        const chave = en.toLowerCase();
        if (vistas.has(chave)) return null;
        vistas.add(chave);
        const pedida = str(p?.img);
        const img = FIG_IDS.has(pedida) ? pedida : figuraDaPalavra(en);
        const o = { en, pt, ex, img: img || null };
        const dica = str(p?.dica);
        if (dica.length > 8) o.dica = dica;
        return o;
      })
      .filter(Boolean)
      .slice(0, 16);
    if (palavras.length < 8) return null;
    // Uma figura por palavra na aula (senão a prática teria duas respostas certas).
    const dona = new Set();
    for (const p of palavras) { if (p.img) { if (dona.has(p.img)) p.img = null; else dona.add(p.img); } }
  }

  const combinacoes = (Array.isArray(data.combinacoes) ? data.combinacoes : [])
    .map((c) => ({ en: str(c?.en), pt: str(c?.pt) })).filter((c) => c.en && c.pt).slice(0, 6);
  const falsosAmigos = (Array.isArray(data.falsosAmigos) ? data.falsosAmigos : [])
    .map((f) => ({ en: str(f?.en), pareceMas: str(f?.pareceMas), significa: str(f?.significa) }))
    .filter((f) => f.en && f.pareceMas && f.significa).slice(0, 3);
  const finalQuiz = (Array.isArray(data.finalQuiz) ? data.finalQuiz : []).map(normalizeQuiz).filter(Boolean).slice(0, 5);
  if (finalQuiz.length < 3) return null;

  return {
    theme: entry ? entry.theme : str(data.theme),
    pt: str(data.pt) || (piloto ? piloto.pt : ""),
    hook, palavras, combinacoes, falsosAmigos, finalQuiz,
  };
};

const scoreVocabQuiz = (lesson, answers) => {
  const quiz = Array.isArray(lesson?.finalQuiz) ? lesson.finalQuiz : [];
  const total = quiz.length;
  if (!Array.isArray(answers) || total === 0) return { score: 0, total, pct: 0, passed: false };
  let score = 0;
  quiz.forEach((q, i) => { if (Number(answers[i]) === q.correctIndex) score++; });
  const pct = Math.round((score / total) * 100);
  return { score, total, pct, passed: pct >= VOCAB_PASS_PCT };
};

module.exports = {
  LEVELS, JOURNEYS, VOCAB_XP, VOCAB_PASS_PCT, MODELS,
  vocabId, buildVocabCatalog, VOCAB_CATALOG, resolveVocab, pilotoDe,
  FIG_IDS, figuraDaPalavra, buildVocabPrompt, VOCAB_SCHEMA,
  normalizeVocabLesson, scoreVocabQuiz,
};
