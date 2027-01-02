// ============================================================
// Testes dos sons do app (services/sons.ts), sem navegador.
// Roda com:  node test-sons.mjs
//
// Um AudioContext FALSO conta quantas notas cada evento agenda.
// Confere: kit padrão (marimba), liga/desliga, meta do dia uma vez
// por dia e o tom do acerto subindo com a sequência.
// ============================================================
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const require = createRequire(import.meta.url);

let pass = 0, fail = 0;
const check = (nome, ok, extra = '') => { if (ok) { pass++; console.log('  ✅ ' + nome); } else { fail++; console.log('  ❌ ' + nome + (extra ? ' — ' + extra : '')); } };

// ── Navegador falso ──────────────────────────────────────────
const guardado = new Map();
globalThis.localStorage = { getItem: k => (guardado.has(k) ? guardado.get(k) : null), setItem: (k, v) => guardado.set(k, String(v)), removeItem: k => guardado.delete(k) };
let notas = [];
const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} });
const no = () => ({ connect() {}, gain: param(), frequency: param(), detune: param(), Q: param(), threshold: param(), ratio: param(), attack: param(), release: param() });
class FakeCtx {
  constructor() { this.currentTime = 0; this.state = 'running'; this.sampleRate = 8000; this.destination = {}; }
  createOscillator() { const o = no(); o.start = () => notas.push(o.frequency.lastSet || 0); o.stop = () => {}; const f = o.frequency; f.setValueAtTime = v => { f.lastSet = v; }; return o; }
  createGain() { return no(); }
  createDynamicsCompressor() { return no(); }
  createConvolver() { return no(); }
  createBiquadFilter() { return no(); }
  createBuffer(c, len) { return { getChannelData: () => new Float32Array(len) }; }
  createBufferSource() { const s = no(); s.start = () => {}; s.stop = () => {}; return s; }
  resume() { return Promise.resolve(); }
}
globalThis.window = { AudioContext: FakeCtx };

execSync('npx esbuild services/sons.ts --bundle --format=cjs --platform=node --outfile=/tmp/sons-test.cjs --log-level=error');
const { sons } = require('/tmp/sons-test.cjs');
const { todayKey } = (() => { execSync('npx esbuild dailyLimit.ts --bundle --format=cjs --platform=node --outfile=/tmp/daily-test.cjs --log-level=error'); return require('/tmp/daily-test.cjs'); })();

console.log('\n── Padrão ──');
check('Kit padrão é a marimba (escolha do Matheus)', sons.kit === 'marimba');
check('Som começa ligado', sons.ligado === true);

console.log('\n── Eventos tocam ──');
notas = []; sons.acerto(1); const nAcerto = notas.length;
check('Acerto agenda notas', nAcerto > 0, `${nAcerto}`);
const tom1 = Math.max(...notas);
notas = []; sons.acerto(4); const tom4 = Math.max(...notas);
check('Acerto sobe de tom com a sequência (4 seguidas > 1)', tom4 > tom1, `${tom1} → ${tom4}`);
for (const ev of ['erro', 'perfeito', 'meta', 'step', 'selo']) { notas = []; sons[ev](); check(`${ev} agenda notas`, notas.length > 0); }
notas = []; sons.fim(75); check('fim(75) agenda notas', notas.length > 0);

console.log('\n── Liga/desliga ──');
sons.setLigado(false);
notas = []; sons.acerto(1); sons.erro(); sons.fim(80); sons.perfeito(); sons.step();
check('Desligado: nenhum som', notas.length === 0, `${notas.length} notas`);
check('Preferência guardada no aparelho', JSON.parse(guardado.get('freedom_sons_v1')).ligado === false);
sons.setLigado(true);

console.log('\n── Meta do dia ──');
guardado.delete('freedom_sons_meta_dia');
check('Antes do primeiro exercício: meta ainda não tocou', sons.metaJaTocouHoje() === false);
notas = []; sons.metaDoDia(); const primeira = notas.length;
notas = []; sons.metaDoDia(); const segunda = notas.length;
check('Meta toca no primeiro exercício terminado do dia', primeira > 0);
check('Meta não repete no mesmo dia', segunda === 0, `${segunda} notas`);
check('Marca usa o mesmo dia da cota diária (todayKey)', guardado.get('freedom_sons_meta_dia') === todayKey());
guardado.set('freedom_sons_meta_dia', '2000-01-01');
notas = []; sons.metaDoDia();
check('Virou o dia: meta toca de novo', notas.length > 0);

console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} passaram, ${fail} falharam\n`);
process.exit(fail === 0 ? 0 : 1);
