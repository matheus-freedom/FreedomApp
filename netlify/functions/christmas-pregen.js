// ============================================================
// FREEDOMAPP — Function agendada: christmas-pregen
// ------------------------------------------------------------
// Roda de hora em hora entre 30/11 e 25/12 e manda gerar com
// antecedência os exercícios do Christmas Challenge, para nenhum
// participante esperar a IA à meia-noite:
//   • antes de começar e nos 3 primeiros dias: dias 1, 2 e 3 em
//     TODAS as combinações (5 níveis × 4 vertentes × 3 exercícios =
//     60 por dia) — pedido do Matheus para o pontapé inicial;
//   • a partir daí: o dia de HOJE e o de AMANHÃ, só nas combinações
//     (nível + vertente) que têm alguém inscrito. Combinação que
//     ninguém escolheu não gasta IA — se alguém trocar para ela, o
//     primeiro a abrir gera na hora (como no Fred explica).
// O trabalho pesado fica na background (até 15 min); esta só dispara.
// Exercício que já existe no banco é pulado, então rodar de novo é
// barato (só leituras).
// ============================================================

const core = require("./lib/christmas-core");
const { signScoped } = require("./lib/journey-sign");

exports.handler = async () => {
  const now = Date.now();
  const today = core.dayNumberAt(now);
  if (today > core.TOTAL_DAYS) return { statusCode: 200 };
  const base = process.env.URL || process.env.DEPLOY_PRIME_URL || process.env.DEPLOY_URL;
  if (!base) { console.error("christmas-pregen: URL indisponível"); return { statusCode: 500 }; }

  const days = today <= 3 ? [1, 2, 3, today + 1] : [today, today + 1];
  const unique = [...new Set(days)].filter(core.isValidDay);
  const payload = JSON.stringify({ days: unique, allCombos: false, ts: now });
  try {
    await fetch(`${base}/.netlify/functions/christmas-pregen-background`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payload, signature: signScoped("xmas-pregen", payload) }),
    });
    console.log("christmas-pregen: disparado para os dias", unique.join(", "));
  } catch (e) { console.error("christmas-pregen: falha ao disparar", e); }
  return { statusCode: 200 };
};
