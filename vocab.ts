// ════════════════════════════════════════════════════════════════
// Fred explica: VOCABULÁRIO — catálogo e tipos do lado do app
// ────────────────────────────────────────────────────────────────
// Mesma regra do servidor (netlify/functions/lib/vocab-core.js): uma
// aula por tema de vocabulário das Seasons, id V_{nível}_{slug}. O
// mesmo tema no mesmo nível em jornadas diferentes é a mesma aula.
// A figura de cada palavra vem da aula; quando a aula não tem, o app
// procura no banco de figuras (public/vocab/figuras.json) pela palavra.
// Assim uma figura nova passa a aparecer também nas aulas já geradas.
// ════════════════════════════════════════════════════════════════
import CURRICULUM from './netlify/functions/lib/journey-curriculum.json';
import { Level } from './types';
import { JourneyId } from './journeys';
import { slugify } from './fredExplains';

export const VOCAB_XP = 40;
export const VOCAB_PASS_PCT = 60;
export const VOCAB_JOURNEYS: JourneyId[] = ['freedom', 'business', 'young', 'traveler'];
const LEVELS: Level[] = [Level.A1, Level.A2, Level.B1, Level.B2, Level.C1];

export const vocabId = (level: Level | string, theme: string) => `V_${level}_${slugify(theme)}`;

export interface VocabEntry {
  id: string;
  level: Level;
  theme: string;
  journeys: { journey: JourneyId; step: number }[];
}

const buildVocabCatalog = (): VocabEntry[] => {
  const porId = new Map<string, VocabEntry>();
  const c = CURRICULUM as any;
  for (const journey of VOCAB_JOURNEYS) {
    for (const level of LEVELS) {
      const grammar: string[] = c.grammar[level] || [];
      const lista: string[] = c.journeys?.[journey]?.vocab?.[level] || [];
      grammar.forEach((_, i) => {
        const theme = lista.length ? lista[i % lista.length] : null;
        if (!theme) return;
        const id = vocabId(level, theme);
        if (!porId.has(id)) porId.set(id, { id, level, theme, journeys: [] });
        const e = porId.get(id)!;
        if (!e.journeys.some(j => j.journey === journey)) e.journeys.push({ journey, step: i + 1 });
      });
    }
  }
  return [...porId.values()];
};

export const VOCAB_CATALOG: VocabEntry[] = buildVocabCatalog();
const POR_ID = new Map(VOCAB_CATALOG.map(e => [e.id, e]));
export const findVocab = (id: string): VocabEntry | undefined => POR_ID.get(id);

/** Os temas de uma jornada num nível, na ordem dos Steps. */
export const vocabDaJornada = (journey: JourneyId, level: Level): VocabEntry[] =>
  VOCAB_CATALOG.filter(e => e.level === level && e.journeys.some(j => j.journey === journey))
    .sort((a, b) => (a.journeys.find(j => j.journey === journey)!.step) - (b.journeys.find(j => j.journey === journey)!.step));

/** O tema de vocabulário do Step (mesma conta do buildSeasonNodes). */
export const vocabDoStep = (level: Level, theme: string): VocabEntry | undefined => POR_ID.get(vocabId(level, theme));

// ── A aula, como o servidor grava ─────────────────────────────
export interface VocabPalavra { en: string; pt: string; ex: string; img: string | null; dica?: string; cor?: string; rotulo?: string }
export interface VocabQuiz { question: string; options: string[]; correctIndex: number; explanation: string }
export interface VocabLesson {
  theme: string;
  pt: string;
  hook: string;
  palavras: VocabPalavra[];
  combinacoes: { en: string; pt: string }[];
  falsosAmigos: { en: string; pareceMas: string; significa: string }[];
  finalQuiz: VocabQuiz[];
}

// ── Figuras ────────────────────────────────────────────────────
export const caminhoFigura = (img: string | null | undefined): string | null => {
  if (!img) return null;
  if (img.startsWith('kids:')) return `/kids/fig/${img.slice(5)}.webp`;
  if (img.startsWith('icone:')) return `/icones/${img.slice(6)}.webp`;
  return `/vocab/fig/${img}.webp`;
};

const limpa = (s: string) => String(s || '').toLowerCase().trim().replace(/^(a|an|the|to)\s+/, '').replace(/[.!?]+$/, '');
let indice: Promise<Map<string, string>> | null = null;
/** Banco de figuras por palavra (carregado uma vez). */
export const indiceDeFiguras = (): Promise<Map<string, string>> => (indice ??= fetch('/vocab/figuras.json')
  .then(r => r.json())
  .then((lista: { id: string; en: string[] }[]) => {
    const m = new Map<string, string>();
    for (const f of lista) for (const w of f.en) { const k = limpa(w); if (!m.has(k)) m.set(k, f.id); }
    return m;
  })
  .catch(() => new Map()));

/** Uma figura serve a uma palavra só por aula: "law" e "lawyer" com a
 *  mesma balança deixavam a prática com duas respostas certas. Fica com
 *  a primeira palavra; as outras viram cartão de texto. */
export const semFigurasRepetidas = <P extends { img?: string | null }>(palavras: P[]): P[] => {
  const dona = new Map<string, number>();
  palavras.forEach((p, i) => { if (p.img && !dona.has(p.img)) dona.set(p.img, i); });
  return palavras.map((p, i) => (p.img && dona.get(p.img) !== i ? { ...p, img: null } : p));
};

/** Completa as figuras que faltam na aula com o banco atual. */
export const completarFiguras = (lesson: VocabLesson, mapa: Map<string, string>): VocabLesson => ({
  ...lesson,
  palavras: semFigurasRepetidas(lesson.palavras.map(p => (p.img || p.cor || p.rotulo ? p : { ...p, img: mapa.get(limpa(p.en)) || null }))),
});
