// ============================================================
// FREEDOMAPP — Geração antecipada das aulas de vocabulário
// ------------------------------------------------------------
// Sem isto, cada um dos 461 temas só é gerado quando o primeiro aluno
// o abre, e esse aluno espera cerca de um minuto. O painel admin
// (aba Vocabulário) usa estas contas para gerar tudo antes do
// lançamento, poucas aulas por vez:
//   resumoAquecimento → quantas estão prontas, gerando, com erro e
//                       faltando, por nível, e o uso de IA somado;
//   planoAquecimento  → quais temas disparar agora, sem passar de
//                       `max` gerações ao mesmo tempo.
// Ordem: A1 primeiro e C1 por último (os níveis com mais alunos ficam
// prontos antes, caso a geração seja pausada no meio). Dentro do nível,
// a ordem do catálogo (Freedom, Business, Young, Traveler).
// Funções puras (sem banco), testadas em test-vocab.mjs.
// ============================================================

const { VOCAB_CATALOG } = require("./vocab-core");

const ORDEM_NIVEIS = ["A1", "A2", "B1", "B2", "C1"];
const MAX_TENTATIVAS = 3; // o mesmo MAX_ATTEMPTS da fred-vocab
const PARADA_MS = 10 * 60 * 1000; // o mesmo STALE_MS da fred-vocab

const CATALOGO_EM_ORDEM = VOCAB_CATALOG
  .map((e, i) => ({ e, i }))
  .sort((a, b) => (ORDEM_NIVEIS.indexOf(a.e.level) - ORDEM_NIVEIS.indexOf(b.e.level)) || (a.i - b.i))
  .map((x) => x.e);

// Estado de um tema a partir do documento fred_vocab/{id} (ou nada).
//   pronta  → aula no ar
//   gerando → geração em andamento (há menos de 10 min)
//   parada  → "gerando" há mais de 10 min: a geração se perdeu
//   erro    → falhou, mas ainda pode tentar de novo
//   falhou  → falhou 3 vezes; só volta pelo botão "Tentar de novo"
//   falta   → ninguém abriu ainda
// Erro do Google por falta de crédito (402 / "prepayment credits are depleted").
// Não é culpa do tema: a geração pausa e o tema não perde tentativa.
const ehSemCredito = (msg) => /prepayment credits|credits are depleted|"code"\s*:\s*402|RESOURCE_EXHAUSTED.*(billing|credit)|sem cr[eé]dito|cr[eé]ditos do gemini esgotados/i.test(String(msg || ""));

const estadoDoTema = (doc, now) => {
  if (!doc) return "falta";
  if (doc.status === "ready") return "pronta";
  if (doc.status === "generating") {
    const desde = doc.updatedAt || doc.createdAt || 0;
    return now - desde > PARADA_MS ? "parada" : "gerando";
  }
  return (doc.attempts || 0) >= MAX_TENTATIVAS ? "falhou" : "erro";
};

const resumoAquecimento = (docs, now, catalogo = CATALOGO_EM_ORDEM) => {
  const contagem = { total: catalogo.length, pronta: 0, gerando: 0, parada: 0, erro: 0, falhou: 0, falta: 0 };
  const porNivel = {};
  const problemas = [];
  const uso = { entrada: 0, saida: 0, aulasComUso: 0 };
  let semCredito = 0;
  for (const e of catalogo) {
    const doc = docs[e.id];
    const estado = estadoDoTema(doc, now);
    contagem[estado]++;
    const n = (porNivel[e.level] = porNivel[e.level] || { total: 0, prontas: 0 });
    n.total++;
    if (estado === "pronta") n.prontas++;
    if (estado === "erro" || estado === "falhou" || estado === "parada") {
      problemas.push({ id: e.id, level: e.level, theme: e.theme, estado, tentativas: doc?.attempts || 0, erro: doc?.lastError || null });
      if (estado !== "parada" && ehSemCredito(doc?.lastError)) semCredito++;
    }
    if (doc?.usage && estado === "pronta") {
      uso.entrada += doc.usage.entrada || 0;
      uso.saida += doc.usage.saida || 0;
      uso.aulasComUso++;
    }
  }
  return { contagem, porNivel, problemas, uso, semCredito, ordemNiveis: ORDEM_NIVEIS };
};

// Temas a disparar agora: os que faltam, com erro (ainda com tentativas)
// ou parados, na ordem dos níveis, até completar `max` em andamento.
const planoAquecimento = (docs, now, max, catalogo = CATALOGO_EM_ORDEM) => {
  let emAndamento = 0;
  const candidatos = [];
  for (const e of catalogo) {
    const estado = estadoDoTema(docs[e.id], now);
    if (estado === "gerando") emAndamento++;
    else if (estado === "falta" || estado === "erro" || estado === "parada") candidatos.push(e);
  }
  const vagas = Math.max(0, max - emAndamento);
  return candidatos.slice(0, vagas);
};

module.exports = { ehSemCredito, estadoDoTema, resumoAquecimento, planoAquecimento, CATALOGO_EM_ORDEM, MAX_TENTATIVAS, PARADA_MS };
