// ============================================================
// Testes da folha "Sair do exercício?" e da retomada (services/activityDraft.ts).
// Roda com:  node test-retomada.mjs
// ============================================================
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const require = createRequire(import.meta.url);
execSync('npx esbuild services/activityDraft.ts --bundle --format=cjs --platform=node --outfile=/tmp/activity-draft.cjs --log-level=error');
const mem = {};
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const D = require('/tmp/activity-draft.cjs');

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) { pass++; console.log(`  ✅ ${name}`); } else { fail++; console.log(`  ❌ ${name} ${extra}`); } };
const conteudo = { questions: Array.from({ length: 10 }, (_, i) => ({ id: i, question: 'q', options: ['a', 'b'], correctAnswerIndex: 0, explanation: '' })) };

console.log('\n── Rascunho e saída guardando ──');
D.saveDraft('u1', { screen: 'quiz', level: 'B1', theme: 'Gramática', subTopic: 't', content: conteudo, journeyContext: null });
check('Exercício recém-aberto não tem progresso (sai sem perguntar)', D.draftHasProgress(D.loadDraft('u1')) === false);
D.updateDraftProgress('u1', { index: 3, score: 2 });
check('Depois de responder, tem progresso (abre a folha)', D.draftHasProgress(D.loadDraft('u1')) === true);
D.pauseDraft('u1');
check('Sair pela folha guarda o rascunho pausado', D.loadDraft('u1')?.paused === true && D.loadDraft('u1')?.progress.index === 3);
D.resumeDraft('u1');
check('Continuar tira a pausa', D.loadDraft('u1')?.paused === false);
D.pauseDraft('u1'); D.updateDraftProgress('u1', { index: 4 });
check('Responder de novo também tira a pausa', D.loadDraft('u1')?.paused === false && D.loadDraft('u1')?.progress.index === 4);
check('Rascunho de outro aluno não aparece', D.loadDraft('u2') === null);
D.saveDraft('u1', { screen: 'writing', level: 'B1', theme: 'Escrita', subTopic: 't', content: { questions: [] }, journeyContext: null });
D.updateDraftProgress('u1', { text: '   ' });
check('Escrita só com espaços não conta como progresso', D.draftHasProgress(D.loadDraft('u1')) === false);
D.updateDraftProgress('u1', { text: 'Hi Julia' });
check('Escrita com texto conta como progresso', D.draftHasProgress(D.loadDraft('u1')) === true);
D.clearDraft('u1');
check('Terminar o exercício apaga o rascunho', D.loadDraft('u1') === null);

console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} passaram, ${fail} falharam\n`);
process.exit(fail === 0 ? 0 : 1);
