// ============================================================
// Testes do recomeço das Freedom Coins (netlify/functions/fr-recomeco.js).
// Roda com:  node test-fr-recomeco.mjs
//
// A function roda de verdade contra um Firestore FALSO em memória
// (preview/fake-firestore.cjs). Confere: só admin, simular não grava,
// zerar guarda cópia e zera saldos e apostas abertas, não zera duas
// vezes, retoma uma execução que caiu sem perder a cópia, desfaz
// somando ao que o aluno ganhou depois, e aguenta muitos alunos.
// ============================================================
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { makeDb, installFakeAdmin } = require('./preview/fake-firestore.cjs');

let pass = 0, fail = 0;
const check = (nome, ok, extra = '') => { if (ok) { pass++; console.log('  ✅ ' + nome); } else { fail++; console.log('  ❌ ' + nome + (extra ? ' — ' + extra : '')); } };

// Um banco só para o processo (o require da function fica em cache);
// cada cenário limpa e semeia de novo.
const { db, store } = makeDb();
installFakeAdmin(db, '.');
const { handler } = require('./netlify/functions/fr-recomeco.js');

const semear = (extra = {}) => {
  store.clear();
  const docs = {
    'users/admin': { userId: 'admin', isAdmin: true, gamification: { frBalance: 5, xp: 900 } },
    'users/ana': { userId: 'ana', gamification: { frBalance: 74.3, xp: 5200 } },
    'users/bia': { userId: 'bia', gamification: { frBalance: 0, xp: 100 } },
    'users/caio': { userId: 'caio', gamification: { frBalance: 12.5, xp: 800 } },
    'users/novo': { userId: 'novo' },
    'duels/d1': { id: 'd1', status: 'invited', stake: 2, players: ['ana', 'caio'] },
    'duels/d2': { id: 'd2', status: 'active', stake: 5, players: ['caio', 'ana'] },
    'duels/d3': { id: 'd3', status: 'finished', stake: 1, players: ['ana', 'bia'] },
    'duels/d4': { id: 'd4', status: 'active', stake: 0, players: ['bia', 'caio'] },
    ...extra,
  };
  for (const [k, v] of Object.entries(docs)) store.set(k, JSON.parse(JSON.stringify(v)));
};
const chamar = async (uid, body) => {
  const r = await handler({ httpMethod: 'POST', headers: { authorization: `Bearer ${uid}`, origin: 'https://freedom.app.br' }, body: JSON.stringify(body) });
  return { status: r.statusCode, body: JSON.parse(r.body) };
};
const saldo = (uid) => store.get(`users/${uid}`).gamification?.frBalance;

console.log('\n── Só o administrador ──');
semear();
check('Aluno comum recebe 403', (await chamar('ana', { action: 'simular' })).status === 403);
check('Sem login recebe 401', (await handler({ httpMethod: 'POST', headers: {}, body: '{}' })).statusCode === 401);

console.log('\n── Simular ──');
semear();
const antesDeSimular = JSON.stringify([...store.entries()]);
const sim = await chamar('admin', { action: 'simular' });
check('Simular responde 200', sim.status === 200, JSON.stringify(sim.body));
check('Conta 3 contas com saldo (admin, Ana, Caio)', sim.body.alunosComSaldo === 3, `${sim.body.alunosComSaldo}`);
check('Soma FR$ 91,80', sim.body.totalFr === 91.8, `${sim.body.totalFr}`);
check('Maior saldo FR$ 74,30', sim.body.maiorSaldo === 74.3);
check('2 duelos abertos com aposta (FR$ 14 em jogo)', sim.body.duelosComAposta === 2 && sim.body.frEmApostas === 14, `${sim.body.duelosComAposta} / ${sim.body.frEmApostas}`);
check('Simular não grava nada', JSON.stringify([...store.entries()]) === antesDeSimular);

console.log('\n── Trava de data (o endereço de teste usa o banco de produção) ──');
{
  const { LIBERADO_EM } = require('./netlify/functions/fr-recomeco.js')._internals;
  check('Liberado só a partir de 03/01/2027 00:00 de Brasília', LIBERADO_EM === Date.parse('2027-01-03T03:00:00Z'));
  if (Date.now() < LIBERADO_EM) {
    const cedo = await chamar('admin', { action: 'zerar', confirmacao: 'ZERAR' });
    check('Antes do lançamento, zerar é recusado', cedo.status === 400 && /03\/01\/2027/.test(cedo.body.error), JSON.stringify(cedo.body));
    check('E nada foi zerado', saldo('ana') === 74.3 && !store.has('fr_recomeco_meta/2027'));
  }
  process.env.FR_RECOMECO_IGNORAR_DATA = '1'; // daqui em diante, testa como se já fosse o dia
}

console.log('\n── Zerar ──');
check('Sem a palavra ZERAR, recusa', (await chamar('admin', { action: 'zerar' })).status === 400);
check('Recusar não mexeu em nada', saldo('ana') === 74.3);
const z = await chamar('admin', { action: 'zerar', confirmacao: 'ZERAR' });
check('Zerar responde 200', z.status === 200, JSON.stringify(z.body));
check('Todos os saldos foram a zero', ['admin', 'ana', 'bia', 'caio'].every((u) => saldo(u) === 0));
check('Conta sem gamificação continua igual', store.get('users/novo').gamification === undefined);
check('O XP não mudou', store.get('users/ana').gamification.xp === 5200);
check('Cópia do saldo da Ana guardada (74,30)', store.get('fr_recomeco_2027/ana')?.antes === 74.3);
check('Quem tinha zero não ganha cópia', !store.has('fr_recomeco_2027/bia'));
check('Apostas dos duelos abertos zeradas', store.get('duels/d1').stake === 0 && store.get('duels/d2').stake === 0);
check('Aposta antiga guardada', store.get('fr_recomeco_2027_duelos/d2')?.stakeAntes === 5);
check('Duelo terminado não é tocado', store.get('duels/d3').stake === 1 && !store.has('fr_recomeco_2027_duelos/d3'));
check('Marcador diz "feito" com os números', store.get('fr_recomeco_meta/2027')?.status === 'feito' && z.body.estado.alunos === 3 && z.body.estado.totalFr === 91.8);

console.log('\n── Não zera duas vezes ──');
store.get('users/ana').gamification.frBalance = 3; // ganhou moedas depois do recomeço
const z2 = await chamar('admin', { action: 'zerar', confirmacao: 'ZERAR' });
check('Segunda vez responde "já feito"', z2.status === 200 && z2.body.jaFeito === true);
check('Moedas novas da Ana continuam (3)', saldo('ana') === 3);
check('Cópia antiga não foi sobrescrita', store.get('fr_recomeco_2027/ana').antes === 74.3);

console.log('\n── Desfazer ──');
store.get('duels/d2').status = 'finished'; // d2 terminou depois do recomeço; d1 segue aberto
check('Sem a palavra DESFAZER, recusa', (await chamar('admin', { action: 'desfazer' })).status === 400);
const d = await chamar('admin', { action: 'desfazer', confirmacao: 'DESFAZER' });
check('Desfazer responde 200', d.status === 200, JSON.stringify(d.body));
check('Ana recebe o antigo SOMADO ao novo (74,30 + 3)', saldo('ana') === 77.3, `${saldo('ana')}`);
check('Caio volta para 12,50', saldo('caio') === 12.5);
check('Aposta do duelo ainda aberto volta', store.get('duels/d1').stake === 2);
check('Duelo que terminou não recebe aposta de volta', store.get('duels/d2').stake === 0);
check('Marcador diz "desfeito"', store.get('fr_recomeco_meta/2027').status === 'desfeito');
const d2 = await chamar('admin', { action: 'desfazer', confirmacao: 'DESFAZER' });
check('Desfazer de novo é recusado (não devolve duas vezes)', d2.status === 400 && saldo('ana') === 77.3);

console.log('\n── Zerar de novo depois de desfazer ──');
const z3 = await chamar('admin', { action: 'zerar', confirmacao: 'ZERAR' });
check('Zera de novo depois de desfeito', z3.status === 200 && saldo('ana') === 0 && saldo('caio') === 0);
check('Nova cópia da Ana guarda o saldo de agora (77,30)', store.get('fr_recomeco_2027/ana').antes === 77.3 && !store.get('fr_recomeco_2027/ana').desfeito, JSON.stringify(store.get('fr_recomeco_2027/ana')));

console.log('\n── Execução que caiu no meio ──');
semear({
  'fr_recomeco_meta/2027': { status: 'rodando', iniciadoEm: 1 },
  'fr_recomeco_2027/ana': { antes: 74.3, em: 1 },  // cópia gravada, mas o saldo não chegou a zerar
});
const r = await chamar('admin', { action: 'zerar', confirmacao: 'ZERAR' });
check('Retomada termina com "feito"', r.status === 200 && store.get('fr_recomeco_meta/2027').status === 'feito');
check('Saldo da Ana zerado na retomada', saldo('ana') === 0);
check('Cópia da Ana continua com o valor verdadeiro (74,30)', store.get('fr_recomeco_2027/ana').antes === 74.3);
check('Os outros também foram zerados e copiados', saldo('caio') === 0 && store.get('fr_recomeco_2027/caio')?.antes === 12.5);

console.log('\n── Muitos alunos (lotes de no máximo 500 escritas) ──');
const muitos = {};
for (let i = 0; i < 950; i++) muitos[`users/a${i}`] = { userId: `a${i}`, gamification: { frBalance: 1.25 } };
semear(muitos);
const g = await chamar('admin', { action: 'zerar', confirmacao: 'ZERAR' });
check('950 alunos zerados sem estourar o lote', g.status === 200 && Object.keys(muitos).every((k) => store.get(k).gamification.frBalance === 0), JSON.stringify(g.body).slice(0, 120));
check('950 + 3 cópias guardadas', [...store.keys()].filter((k) => k.startsWith('fr_recomeco_2027/')).length === 953);

console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} passaram, ${fail} falharam\n`);
process.exit(fail === 0 ? 0 : 1);
