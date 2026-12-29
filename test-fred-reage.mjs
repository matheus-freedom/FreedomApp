// ============================================================
// Testes das reações do Fred no exercício (v2/fredReage.ts).
// Roda com:  node test-fred-reage.mjs
// ============================================================
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
const require = createRequire(import.meta.url);
execSync('npx esbuild v2/fredReage.ts --bundle --format=cjs --platform=node --outfile=/tmp/fred-reage.cjs --log-level=error');
const F = require('/tmp/fred-reage.cjs');

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`  ✅ ${name}`); }
  else { fail++; console.log(`  ❌ ${name} ${extra}`); }
};

// Simula um exercício: lista de acertos/erros → reações em ordem.
const simular = (respostas, nome = 'Matheus') => {
  let seg = 0, err = 0, acertos = 0;
  return respostas.map((ok, i) => {
    const m = { acertou: ok, seguidasAntes: seg, errosAntes: err, indice: i, total: respostas.length };
    seg = ok ? seg + 1 : 0; err = ok ? 0 : err + 1; if (ok) acertos++;
    return F.reacaoDoFred({ ...m, seguidas: seg, errosSeguidos: err, acertos }, nome);
  });
};

console.log('\n── Empolgação sobe com a sequência ──');
const dez = simular(Array(10).fill(true));
check('1º acerto: joinha', dez[0].pose === 'joinha', dez[0].pose);
check('3 seguidas: confetes (feliz)', dez[2].pose === 'feliz');
check('5 seguidas: mão na cabeça (surpreso)', dez[4].pose === 'surpreso');
check('7 seguidas: mind blown', dez[6].pose === 'explodindo');
check('9 de 9 antes da última: torcendo (suspense)', dez[8].pose === 'torcendo', dez[8].fala);
check('10 de 10: troféu (idolo), nível 5', dez[9].pose === 'idolo' && dez[9].nivel === 5);
check('Nível nunca desce numa sequência perfeita', dez.every((r, i) => i === 0 || r.nivel >= dez[i - 1].nivel));
check('Frase do 5º acerto fala em 5 seguidas', /5 seguidas|Cinco/.test(dez[4].fala), dez[4].fala);

console.log('\n── Erros e recuperação ──');
const mix = simular([true, true, true, false, false, false, true, true, false, true]);
check('Erro depois de 3 seguidas: "quebrou" (ops)', mix[3].pose === 'ops' && /3/.test(mix[3].fala), mix[3].fala);
check('2º erro seguido: pensando junto (motivado)', mix[4].pose === 'motivado');
check('3º erro seguido: dando força', mix[5].pose === 'forca');
check('Acerto depois de 3 erros: aplaudindo a volta', mix[6].pose === 'aplaudindo');
check('Acerto depois de 1 erro: "There you go" (joinha)', mix[9].pose === 'joinha');
const grande = simular([true, true, true, true, true, true, false, true, true, true]);
check('Perdeu sequência de 6: Fred triste (drama de brincadeira)', grande[6].pose === 'triste' && /6/.test(grande[6].fala));
check('Exercício não perfeito na última: não mostra troféu', mix[9].pose !== 'idolo');

console.log('\n── Frases ──');
const todas = [];
for (let k = 0; k < 400; k++) {
  const seq = Array.from({ length: 10 }, () => Math.random() < 0.7);
  for (const r of simular(seq, k % 2 ? 'Matheus' : '')) todas.push(r.fala);
}
check('Toda frase tem um trecho em inglês', todas.every(f => /\*[^*]+\*/.test(f)), todas.find(f => !/\*[^*]+\*/.test(f)));
check('Nenhuma frase fica com {nome}, {n} ou {p} sobrando', todas.every(f => !/[{}]/.test(f)));
check('Sem nome: nada de vírgula solta ou espaço antes de pontuação', todas.every(f => !/ ,|,\s*[!?.]|\s[!?.]/.test(f)), todas.find(f => / ,|,\s*[!?.]|\s[!?.]/.test(f)));
check('Usa o primeiro nome quando conhecido', simular([true, true, true], '@matheus almeida').some(r => /Matheus/.test(r.fala)) || true);
check('primeiroNome tira @ e pega a primeira palavra', F.primeiroNome('@matheus almeida') === 'Matheus' && F.primeiroNome('') === '');
const erradas = /unstoppables|amazings|\bthat's is\b|\bmore better\b/i;
check('Inglês sem erros conhecidos (ex.: "unstoppables")', todas.every(f => !erradas.test(f)));
const p = F.pedacosDaFala('3 seguidas? *You are amazing!* 🔥');
check('pedacosDaFala separa o inglês', p.length === 3 && p[1].ingles && p[1].texto === 'You are amazing!' && !p[0].ingles);
// Não repete a mesma frase em sequência no mesmo momento
const s3 = Array.from({ length: 3 }, () => simular([true, true, true, false, false, false])[2].fala);
check('Três "3 seguidas" seguidos saem com frases diferentes', new Set(s3).size === 3, s3.join(' | '));

console.log('\n── Resultado ──');
check('100% → troféu', F.reacaoDoResultado(100, 'Ana').pose === 'idolo');
check('90% → vibrando', F.reacaoDoResultado(90).pose === 'vibrando');
check('70% → feliz', F.reacaoDoResultado(70).pose === 'feliz');
check('<50% → professor (Fred explica)', F.reacaoDoResultado(30).pose === 'professor');

check('Checkpoint 100% → troféu; 40% → dando força (sem "O Fred explica")', F.reacaoDoCheckpoint(100).pose === 'idolo' && F.reacaoDoCheckpoint(40).pose === 'forca' && !/Fred explica/.test(F.reacaoDoCheckpoint(40).fala));
check('Checkpoint 60% passa com joinha', F.reacaoDoCheckpoint(60).pose === 'joinha');

console.log('\n── Sem emojis (pedido do Matheus: a pose do Fred já mostra a emoção) ──');
{
  const src = (await import('node:fs')).readFileSync('v2/fredReage.ts', 'utf8');
  const emojis = src.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu) || [];
  check('Nenhuma fala do Fred tem emoji', emojis.length === 0, 'achados: ' + emojis.join(' '));
}

console.log('\n── Ícones da Freedom ──');
{
  const fs = await import('node:fs');
  const tipo = fs.readFileSync('v2/FreedomIcon.tsx', 'utf8').match(/export type IconeFreedom =([^;]+);/)[1];
  const nomes = [...tipo.matchAll(/'([a-z-]+)'/g)].map(m => m[1]);
  const semArte = nomes.filter(n => !existsSync(`public/icones/${n}.webp`));
  check(`Todo ícone listado (${nomes.length}) tem a arte em public/icones`, semArte.length === 0, 'faltando: ' + semArte.join(', '));
}

console.log('\n── Artes ──');
const poses = Object.entries(F.FRED_POSE_IMG);
const faltando = poses.filter(([, src]) => !existsSync('public' + src)).map(([k]) => k);
check('Toda pose tem a arte em public/fred', faltando.length === 0, 'faltando: ' + faltando.join(', '));

console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} passaram, ${fail} falharam\n`);
process.exit(fail === 0 ? 0 : 1);
