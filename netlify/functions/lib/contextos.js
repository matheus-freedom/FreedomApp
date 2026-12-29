// ============================================================
// Contextos variados para os exercícios gerados pela IA.
// ------------------------------------------------------------
// Antes, cada gerador tinha uma lista curta de cenários (18 na
// prática, ~10 por jornada) e sorteava um. Com muitos exercícios, os
// mesmos voltavam sempre ("a coworking space in São Paulo", "a night
// bus in Buenos Aires"...). Agora todos leem contextos.json, que tem
// centenas de situações separadas por público (crianças, adolescentes,
// adultos) e por área da vida, mais formatos de texto e lugares.
//
// Na Jornada a escolha é determinística pela posição do exercício
// (semente = id do banco): exercícios vizinhos caem em situações
// diferentes e a geração continua reprodutível.
// ============================================================
const BANCO = require("./contextos.json");

// Hash FNV-1a de 32 bits + gerador mulberry32: a mesma semente dá
// sempre a mesma sequência de sorteios.
const hash32 = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
};
const gerador = (semente) => {
  let a = hash32(String(semente));
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// "adultos.viagem" → [{ cenario, publico }]
const situacoes = (chaves) => chaves.flatMap((k) => {
  const [publico, area] = String(k).split(".");
  const lista = (BANCO.publicos[publico] || {})[area];
  return Array.isArray(lista) ? lista.map((cenario) => ({ cenario, publico })) : [];
});

const IDADE = { criancas: "children aged 7 to 12", adolescentes: "teenagers aged 13 to 17", adultos: "adults" };

/**
 * Sorteia um contexto.
 * @param {object} o
 * @param {string[]} o.chaves  áreas permitidas, ex.: ["adultos.viagem"]; padrão = jornada freedom
 * @param {string}  [o.semente] mesma semente → mesmo contexto (Jornada)
 * @param {boolean} [o.formato] sorteia também o formato do texto (leitura/listening)
 * @param {number}  [o.chanceLugar] chance de citar uma cidade (0 a 1)
 */
const escolherContexto = ({ chaves, semente, formato = false, chanceLugar = 0.35 } = {}) => {
  const lista = situacoes(chaves && chaves.length ? chaves : BANCO.jornadas.freedom);
  const r = semente ? gerador(`${semente}:${BANCO.versao}`) : Math.random;
  const item = lista[Math.floor(r() * lista.length)] || { cenario: "everyday life", publico: "adultos" };
  return {
    cenario: item.cenario,
    publico: item.publico,
    formato: formato ? BANCO.formatos[Math.floor(r() * BANCO.formatos.length)] : null,
    lugar: r() < chanceLugar ? BANCO.lugares[Math.floor(r() * BANCO.lugares.length)] : null,
  };
};

// Bloco de instrução em inglês, para colar no prompt.
const blocoContexto = (ctx) => [
  `- Situation for this activity: ${ctx.cenario}${ctx.lugar ? `, in ${ctx.lugar}` : ""}. If the topic or vocabulary theme does not fit this situation, invent a NEW everyday situation for the same audience instead, never one of the overused contexts below.`,
  `- Audience: ${IDADE[ctx.publico] || "adults"}. Keep characters, places and problems believable for this audience.`,
  ctx.formato ? `- Text format: ${ctx.formato}.` : null,
  `- AVOID these overused contexts: ${BANCO.evitar.join(", ")}.`,
].filter(Boolean).join("\n");

const chavesDaJornada = (journeyId) => BANCO.jornadas[journeyId] || BANCO.jornadas.freedom;

module.exports = { escolherContexto, blocoContexto, chavesDaJornada, BANCO };
