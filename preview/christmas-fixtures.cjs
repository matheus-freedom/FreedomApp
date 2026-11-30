// Gera preview/christmas-fixtures.json (status montado pelas regras
// de verdade do servidor) para o preview do Christmas Challenge.
//   node preview/christmas-fixtures.cjs
const core = require('../netlify/functions/lib/christmas-core.js');
const DAY = 86400000;
const at = (d, h = 20) => core.START_MS + (d - 1) * DAY + h * 3600000;
const build = (late) => {
  const days = {};
  for (let d = 1; d <= 6; d++) if (!(late && d === 6)) days[d] = { slots: { 0: { at: at(d) }, 1: { at: at(d) }, 2: { at: at(d) } } };
  days[4] = { slots: { 0: { at: at(5, 9) }, 1: { at: at(5, 9) }, 2: { at: at(5, 9) } } };
  days[7] = { slots: { 0: { at: at(7, 10) } } };
  return { days, storiesApproved: 2 };
};
const nowDash = core.START_MS + 6 * DAY + 15 * 3600000;
const nowPre = Date.UTC(2026, 10, 30, 18);
const out = {
  dash: { now: nowDash, status: core.computeStatus(build(false), nowDash) },
  late: { now: nowDash, status: core.computeStatus(build(true), nowDash) },
  pre: { now: nowPre, status: core.computeStatus({}, nowPre) },
};
require('fs').writeFileSync(require('path').join(__dirname, 'christmas-fixtures.json'), JSON.stringify(out));
console.log('ok');
