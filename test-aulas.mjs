// ============================================================
// Testes do aviso do step no app (v2/aulasRegras.ts)
// O ponto mais delicado: o step da aula é o stepNumber, e não a
// posição na trilha, porque os Reviews ocupam posições.
// Rodar: node test-aulas.mjs
// ============================================================
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
execSync('npx esbuild v2/aulasRegras.ts --bundle --format=cjs --platform=node --outfile=/tmp/aulas-test.cjs --log-level=error', { stdio: 'inherit' });
const require = createRequire(import.meta.url);
const A = require('/tmp/aulas-test.cjs');
const CUR = require('./netlify/functions/lib/journey-curriculum.json');

let ok = 0, falhas = 0;
const t = (nome, cond) => { if (cond) ok++; else { falhas++; console.log('FALHOU:', nome); } };

// ── nodeDaAula: stepNumber, não posição ──
for (const [jornada, season, nivel] of [['freedom', 0, 'A1'], ['business', 2, 'B1'], ['young', 4, 'C1']]) {
  const temas = CUR.grammar[nivel];
  temas.forEach((tema, i) => {
    const n = A.nodeDaAula(jornada, { nivel, season, step: i + 1, tema });
    t(`${jornada} ${nivel} step ${i + 1} é um step`, n && n.type === 'step');
    t(`${jornada} ${nivel} step ${i + 1} tem o tema certo`, n && n.grammarTopic === tema);
  });
}
const s4 = A.nodeDaAula('freedom', { nivel: 'A1', season: 0, step: 4, tema: CUR.grammar.A1[3] });
t('Step 4 fica na posição 4 (depois do Review 1)', s4 && s4.index === 4);
const s7 = A.nodeDaAula('freedom', { nivel: 'A1', season: 0, step: 7, tema: CUR.grammar.A1[6] });
t('Step 7 fica na posição 8 (depois de 2 Reviews)', s7 && s7.index === 8);
t('step fora da season dá null', A.nodeDaAula('freedom', { nivel: 'A1', season: 0, step: 999, tema: 'x' }) === null);
t('season inválida dá null', A.nodeDaAula('freedom', { nivel: 'A1', season: 9, step: 1, tema: 'x' }) === null);
t('aviso sem step dá null', A.nodeDaAula('freedom', null) === null);

// ── exercicioDoStep ──
const node = A.nodeDaAula('freedom', { nivel: 'A1', season: 0, step: 3, tema: '' });
let r = A.exercicioDoStep(node, undefined);
t('nada feito: abre o primeiro', r.kind === node.kinds[0] && r.feitos === 0 && !r.completo);
r = A.exercicioDoStep(node, { exercises: { [node.kinds[0]]: { bestPct: 90 }, [node.kinds[1]]: { bestPct: 80 } } });
t('2 feitos: abre o terceiro', r.kind === node.kinds[2] && r.feitos === 2 && !r.completo);
const todos = Object.fromEntries(node.kinds.map((k, i) => [k, { bestPct: i === 3 ? 40 : 90 }]));
r = A.exercicioDoStep(node, { exercises: todos });
t('todos feitos: completo', r.completo && r.feitos === node.kinds.length);
t('todos feitos: oferece o de pior nota', r.kind === node.kinds[3]);

// ── stepAnterior (revisar em vez de adiantar) ──
let ant = A.stepAnterior('freedom', { nivel: 'A1', season: 0, step: 3, tema: '' });
t('anterior do step 3 é o step 2', ant && ant.season === 0 && ant.node.type === 'step' && ant.node.stepNumber === 2 && ant.node.grammarTopic === CUR.grammar.A1[1]);
ant = A.stepAnterior('freedom', { nivel: 'A1', season: 0, step: 4, tema: '' });
t('anterior do step 4 pula o Review e é o step 3', ant && ant.node.type === 'step' && ant.node.stepNumber === 3 && ant.node.index === 2);
ant = A.stepAnterior('business', { nivel: 'A2', season: 1, step: 1, tema: '' });
t('anterior do step 1 do A2 é o último step do A1', ant && ant.season === 0 && ant.nivel === 'A1' && ant.node.stepNumber === CUR.grammar.A1.length);
t('step 1 do A1 não tem anterior', A.stepAnterior('freedom', { nivel: 'A1', season: 0, step: 1, tema: '' }) === null);
t('aviso sem step não tem anterior', A.stepAnterior('freedom', null) === null);

// ── horaBR ──
t('9:00 → 9h', A.horaBR('9:00') === '9h');
t('09:00 → 9h', A.horaBR('09:00') === '9h');
t('19:30 → 19h30', A.horaBR('19:30') === '19h30');
t('19h → 19h', A.horaBR('19h') === '19h');
t('vazio → vazio', A.horaBR('') === '' && A.horaBR(null) === '');

// ── quandoEhAAula ──
const agora = new Date(2026, 11, 30, 14, 0); // qua, 30/12/2026
t('sem data: próxima aula', A.quandoEhAAula(null, agora) === 'próxima aula');
t('data com dia da semana', A.quandoEhAAula({ data: '2027-01-05', hora: '9:00' }, agora) === 'aula de ter, 05/01, às 9h');
t('hoje', A.quandoEhAAula({ data: '2026-12-30', hora: '19:30' }, agora) === 'aula de hoje, às 19h30');
t('amanhã (virada do ano)', A.quandoEhAAula({ data: '2026-12-31', hora: '8:00' }, agora) === 'aula de amanhã, às 8h');
t('sem hora', A.quandoEhAAula({ data: '2027-01-05', hora: '' }, agora) === 'aula de ter, 05/01');

// ── datas da lista ──
t('mês por extenso', A.mesPorExtenso('2026-12') === 'Dezembro de 2026' && A.mesPorExtenso('2027-03-04') === 'Março de 2027');
t('dia da semana', A.diaDaSemana('2027-01-05') === 'ter' && A.diaDoMes('2027-01-05') === 5);

console.log(`\n${ok} passaram, ${falhas} falharam`);
process.exit(falhas ? 1 : 0);
