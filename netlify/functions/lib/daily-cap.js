// ============================================================
// FREEDOMAPP — lib/daily-cap
// ------------------------------------------------------------
// TETO DIÁRIO GERAL de XP e Freedom Coins (decisão do Matheus,
// 30/12/2026): no máximo 1.000 XP e FR$ 10 por dia, somando TUDO
// o que rende pontos: exercícios (award-activity), aulas do Fred
// explica (fred-explains), Duelo da Roleta (duel) e Games ao vivo
// (games). Os tetos próprios do Duelo e dos Games continuam valendo
// por dentro deste (eles evitam que um jogo rápido coma o dia todo).
//
// As moedas andam junto com o XP: se o teto corta parte do XP de um
// prêmio, corta a mesma fração das moedas. Bateu 1.000 XP, as moedas
// param também. O pote apostado no Duelo NÃO passa por aqui (é FR$
// do próprio aluno e do adversário, não prêmio do app).
//
// O "dia" é o mesmo que o app já usava para a cota de exercícios e
// para o dailyXpEarned: a data UTC (vira às 21h no horário de Brasília).
// ============================================================

const DAILY_XP_CAP = 1000;
const DAILY_FR_CAP = 10;

const round2 = (n) => Math.round(n * 100) / 100;
const dayKey = (now) => new Date(now instanceof Date ? now.getTime() : now).toISOString().split("T")[0];

// Aplica o teto no objeto gamification `g` (o documento já lido, MUTADO
// aqui) e devolve quanto do prêmio pode ser pago.
//   capped:  o teto cortou alguma coisa deste prêmio
//   reached: depois deste prêmio, o aluno está no teto de hoje
const capDaily = (g, xp, fr, now) => {
  const today = dayKey(now);
  if (g.lastXpGainDate !== today) { g.dailyXpEarned = 0; g.dailyFrEarned = 0; g.lastXpGainDate = today; }
  const usedXp = Math.max(0, g.dailyXpEarned || 0);
  // Docs gravados antes deste teto não têm dailyFrEarned: no dia da
  // troca, estima pelo XP (100 XP = FR$ 1, a taxa dos exercícios).
  const usedFr = typeof g.dailyFrEarned === "number" ? Math.max(0, g.dailyFrEarned) : round2(usedXp / 100);
  const wantXp = Math.max(0, xp || 0);
  const wantFr = round2(Math.max(0, fr || 0));

  const payXp = Math.max(0, Math.min(wantXp, DAILY_XP_CAP - usedXp));
  const frPelaFracao = wantXp > 0 ? wantFr * (payXp / wantXp) : wantFr;
  const payFr = round2(Math.max(0, Math.min(frPelaFracao, round2(DAILY_FR_CAP - usedFr))));

  g.dailyXpEarned = usedXp + payXp;
  g.dailyFrEarned = round2(usedFr + payFr);
  return {
    xp: payXp,
    fr: payFr,
    capped: payXp < wantXp || payFr < wantFr,
    reached: g.dailyXpEarned >= DAILY_XP_CAP || g.dailyFrEarned >= DAILY_FR_CAP,
  };
};

module.exports = { DAILY_XP_CAP, DAILY_FR_CAP, dayKey, capDaily };
