// ============================================================
// Testes do teto diário geral de XP e Freedom Coins
// (netlify/functions/lib/daily-cap.js) e da cota de 10 exercícios.
// Roda com:  node test-teto.mjs
//
// Regras (decisão do Matheus, 30/12/2026):
//  • no máximo 1.000 XP e FR$ 10 por dia, somando exercícios, aulas
//    do Fred explica, Duelo e Games;
//  • as moedas param junto com o XP (corte proporcional);
//  • a cota diária passa de 8 para 10 exercícios, e a Jornada conta.
// ============================================================
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { capDaily, DAILY_XP_CAP, DAILY_FR_CAP, dayKey } = require('./netlify/functions/lib/daily-cap.js');

let pass = 0, fail = 0;
const check = (nome, ok, extra = '') => { if (ok) { pass++; console.log('  ✅ ' + nome); } else { fail++; console.log('  ❌ ' + nome + (extra ? ' — ' + extra : '')); } };

const AGORA = new Date('2027-01-05T15:00:00Z');
const HOJE = dayKey(AGORA);

console.log('\nTeto de 1.000 XP e FR$ 10');
check('Constantes: 1.000 XP e FR$ 10', DAILY_XP_CAP === 1000 && DAILY_FR_CAP === 10);

// 10 exercícios perfeitos chegam exatamente no teto; o 11º não rende nada.
{
  const g = {};
  let xp = 0, fr = 0, ultimo;
  for (let i = 0; i < 10; i++) { ultimo = capDaily(g, 100, 1, AGORA); xp += ultimo.xp; fr += ultimo.fr; }
  check('10 exercícios de 100% somam 1.000 XP e FR$ 10', xp === 1000 && Math.abs(fr - 10) < 1e-9, `${xp} XP, FR$ ${fr}`);
  check('O 10º marca que o teto foi atingido', ultimo.reached === true && ultimo.capped === false);
  const d11 = capDaily(g, 80, 0.8, AGORA);
  check('O 11º exercício não rende XP nem moedas', d11.xp === 0 && d11.fr === 0 && d11.capped === true);
}

// Corte parcial: as moedas caem na mesma proporção do XP.
{
  const g = { lastXpGainDate: HOJE, dailyXpEarned: 950, dailyFrEarned: 9.5 };
  const r = capDaily(g, 100, 1, AGORA);
  check('Faltando 50 XP, um exercício de 100 rende 50 XP e FR$ 0,50', r.xp === 50 && r.fr === 0.5 && r.capped && r.reached, JSON.stringify(r));
  check('Contadores do dia ficam no teto', g.dailyXpEarned === 1000 && g.dailyFrEarned === 10);
}

// Duelo (vitória: 50 XP e FR$ 0,50) perto do teto.
{
  const g = { lastXpGainDate: HOJE, dailyXpEarned: 980, dailyFrEarned: 9.8 };
  const r = capDaily(g, 50, 0.5, AGORA);
  check('Duelo faltando 20 XP paga 20 XP e FR$ 0,20', r.xp === 20 && r.fr === 0.2, JSON.stringify(r));
}

// Games e aulas somam no mesmo contador dos exercícios.
{
  const g = {};
  capDaily(g, 700, 7, AGORA);          // exercícios
  capDaily(g, 40, 0, AGORA);           // aula do Fred explica (só XP)
  const jogo = capDaily(g, 200, 1, AGORA);  // games
  const duelo = capDaily(g, 200, 2, AGORA); // duelo
  check('Aula + games + duelo entram no mesmo teto', g.dailyXpEarned === 1000, `${g.dailyXpEarned}`);
  check('Games pagam o que cabe (200 XP)', jogo.xp === 200);
  check('Duelo pega só o resto (60 XP) e as moedas na proporção (FR$ 0,60)', duelo.xp === 60 && duelo.fr === 0.6, JSON.stringify(duelo));
}

// Moedas sem XP (aula rende 0 FR$) e prêmio só de moedas.
{
  const g = { lastXpGainDate: HOJE, dailyXpEarned: 1000, dailyFrEarned: 9 };
  const r = capDaily(g, 40, 0, AGORA);
  check('Aula depois do teto: 0 XP', r.xp === 0 && r.capped);
  const g2 = { lastXpGainDate: HOJE, dailyXpEarned: 1000, dailyFrEarned: 9 };
  const r2 = capDaily(g2, 15, 0.1, AGORA);
  check('Depois de 1.000 XP as moedas param junto', r2.xp === 0 && r2.fr === 0);
}

// Virada do dia zera tudo.
{
  const g = { lastXpGainDate: '2027-01-04', dailyXpEarned: 1000, dailyFrEarned: 10 };
  const r = capDaily(g, 90, 0.9, AGORA);
  check('Novo dia: contadores zeram e o exercício rende inteiro', r.xp === 90 && r.fr === 0.9 && g.lastXpGainDate === HOJE && g.dailyXpEarned === 90);
}

// Perfil gravado antes do teto novo (sem dailyFrEarned).
{
  const g = { lastXpGainDate: HOJE, dailyXpEarned: 800 };
  const r = capDaily(g, 100, 1, AGORA);
  check('Perfil antigo: estima as moedas do dia pelo XP (800 XP = FR$ 8)', r.xp === 100 && r.fr === 1 && g.dailyFrEarned === 9, JSON.stringify(g));
}

// Repetição chega com 0 e não marca corte.
{
  const g = { lastXpGainDate: HOJE, dailyXpEarned: 300, dailyFrEarned: 3 };
  const r = capDaily(g, 0, 0, AGORA);
  check('Repetição: 0 XP, sem aviso de corte', r.xp === 0 && r.fr === 0 && r.capped === false && g.dailyXpEarned === 300);
}

// Valores estranhos não quebram nem pagam a mais.
{
  const g = {};
  const r = capDaily(g, -50, -1, AGORA);
  check('Valores negativos viram 0', r.xp === 0 && r.fr === 0);
  const g2 = {};
  const r2 = capDaily(g2, 5000, 50, AGORA);
  check('Prêmio enorme é cortado no teto', r2.xp === 1000 && r2.fr === 10);
}

console.log('\nCota de 10 exercícios e uso do teto nas functions');
const ler = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
check('dailyLimit.ts: cota de 10', /export const DAILY_LIMIT = 10;/.test(ler('./dailyLimit.ts')));
check('account.js (servidor): cota de 10', /const DAILY_LIMIT = 10;/.test(ler('./netlify/functions/account.js')));
for (const f of ['award-activity', 'fred-explains', 'duel', 'games']) {
  const src = ler(`./netlify/functions/${f}.js`);
  check(`${f}.js usa o teto geral (capDaily)`, src.includes('require("./lib/daily-cap")') && src.includes('capDaily('));
  check(`${f}.js não tem mais o teto antigo de 800`, !src.includes('DAILY_XP_LIMIT'));
}
check('award-activity.js guarda a nota cortada no total (nota forjada não estraga a média)', ler('./netlify/functions/award-activity.js').includes('score: Math.min(s, t)'));
const telaHist = ler('./components/MyActivitiesScreen.tsx');
check('Minhas atividades corta cada nota entre 0% e 100% na média', /Math\.max\(0, Math\.min\(1,/.test(telaHist) && !telaHist.includes('acc + r.score /'));
const app = ler('./App.tsx');
check('Jornada continua gastando a cota (incrementActivityCount no início da Jornada)', (app.match(/api\.incrementActivityCount\(/g) || []).length >= 2);
check('App mostra o aviso "Máximo de XP do dia"', app.includes('<TetoAtingido'));

console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} passaram, ${fail} falharam\n`);
process.exit(fail === 0 ? 0 : 1);
