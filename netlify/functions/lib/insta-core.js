// ============================================================
// FREEDOMAPP — lib/insta-core
// ------------------------------------------------------------
// Regras do "card do dia" para o Instagram (decisões do Matheus,
// 30/12/2026). Funções puras, sem banco: a function insta-bonus.js
// usa estas regras e o test-insta.mjs confere cada uma.
//
//  • Meta do dia: pelo menos 3 exercícios concluídos (Praticar ou
//    Jornada). Com a meta feita, o aluno pode gerar o card.
//  • Postou o card nos stories marcando @instafreedom_ e enviou o
//    print: depois da aprovação do admin, ganha 30% do XP e das
//    Freedom Coins que fez naquele dia. Esse bônus passa do teto
//    diário de 1.000 XP / FR$ 10 e conta no ranking.
//  • O bônus é calculado na hora do envio do print. Quem posta depois
//    de fechar os 10 exercícios do dia ganha mais.
//  • Um bônus por semana (a mesma semana do ranking). Print recusado
//    libera a vaga da semana.
// ============================================================

const BONUS_RATE = 0.3;
const MIN_EXERCISES = 3;
const FULL_EXERCISES = 10;
const INSTAGRAM = "@instafreedom_";
// Imagem do print: JPEG comprimido no navegador (~150-300 KB). O teto
// protege o documento do Firestore (máx. 1 MB).
const MAX_IMAGE_CHARS = 900 * 1024;

const round2 = (n) => Math.round(n * 100) / 100;
// Mesmo "dia" da cota e do teto diário: a data UTC.
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
const EXERCISE_TYPES = new Set(["quiz", "writing"]);

// Resumo de um dia a partir dos registros do histórico do aluno: quantos
// exercícios ele concluiu e quanto XP e FR$ ganhou somando tudo
// (exercícios, aulas, duelos, games). Bônus anteriores não entram.
const summarizeDay = (records, day) => {
  let exercises = 0, xp = 0, fr = 0;
  for (const r of records || []) {
    if (!r || r.type === "bonus" || dayOf(r.date) !== day) continue;
    if (EXERCISE_TYPES.has(r.type)) exercises += 1;
    xp += Math.max(0, Number(r.xpGained) || 0);
    fr += Math.max(0, Number(r.frGained) || 0);
  }
  return { exercises, xp, fr: round2(fr) };
};

const bonusOf = (summary) => ({
  xp: Math.round(Math.max(0, summary.xp) * BONUS_RATE),
  fr: round2(Math.max(0, summary.fr) * BONUS_RATE),
});

// O print pode ser de hoje ou de ontem (quem fez os exercícios à noite
// e postou depois da virada do dia não perde o bônus).
const allowedDays = (now) => [dayOf(now), dayOf(now - 86400000)];

// O aluno já tem um envio valendo nesta semana? (pendente ou aprovado)
const postOfWeek = (posts, week) =>
  (posts || []).find((p) => p && p.week === week && (p.status === "pending" || p.status === "approved")) || null;

const validImage = (image) =>
  typeof image === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(image) && image.length <= MAX_IMAGE_CHARS;

const dateLabel = (day) => { const [, m, d] = String(day).split("-"); return `${d}/${m}`; };

module.exports = {
  BONUS_RATE, MIN_EXERCISES, FULL_EXERCISES, INSTAGRAM, MAX_IMAGE_CHARS,
  round2, dayOf, summarizeDay, bonusOf, allowedDays, postOfWeek, validImage, dateLabel,
};
