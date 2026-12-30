// ============================================================
// Em que Step da Jornada a turma está, e quando é a próxima aula.
// Só cálculo. A sequência da Jornada (journey-curriculum.json) é a mesma
// da Gestão e do LPG, na mesma ordem: nível + posição identificam o Step.
// ============================================================
const { grammar } = require("./journey-curriculum.json");

const NIVEIS = ["A1", "A2", "B1", "B2", "C1"];
const nivelDaJornada = (bruto) => {
  const n = String(bruto || "").trim().toUpperCase();
  return NIVEIS.includes(n) ? n : n === "A0" || n === "KIDS" ? "A1" : null; // A0 e Kids seguem o caminho do A1
};
const chave = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

const passo = (nivel, indice) => (nivel && grammar[nivel]?.[indice]
  ? { nivel, season: NIVEIS.indexOf(nivel), step: indice + 1, tema: grammar[nivel][indice] } : null);

// `daAula` é a posição que o LPG informa para a aula usada na chamada.
const passoDaAula = ({ nivel, conteudo, daAula }) => {
  const n = nivelDaJornada(nivel), t = chave(conteudo);
  const i = n && t ? grammar[n].findIndex((g) => chave(g) === t) : -1;
  return i >= 0 ? passo(n, i) : daAula ? passo(daAula.nivel, daAula.indice) : null;
};
const seguinte = (p, nivelDaTurma) => {
  const n = nivelDaJornada(nivelDaTurma);
  return n && n !== p.nivel ? passo(n, 0) : passo(p.nivel, p.step);
};

// ── Próxima aula ─────────────────────────────────────────────
// Mesmas regras da Gestão (src/lib/feriados.ts): feriados nacionais e
// recesso de 24/12 até a primeira segunda-feira útil de janeiro.
const iso = (d) => d.toISOString().slice(0, 10);
const mais = (dia, n) => { const d = new Date(`${dia}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const semana = (dia) => new Date(`${dia}T12:00:00Z`).getUTCDay();
const pascoa = (ano) => {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const g = Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const x = h + l - 7 * m + 114;
  return `${ano}-${String(Math.floor(x / 31)).padStart(2, "0")}-${String((x % 31) + 1).padStart(2, "0")}`;
};
const FIXOS = ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"];
const feriado = (dia) => {
  if (FIXOS.includes(dia.slice(5))) return true;
  const p = pascoa(Number(dia.slice(0, 4)));
  return [-48, -47, -2, 60].some((n) => mais(p, n) === dia);
};
const recesso = (dia) => {
  if (dia.slice(5) >= "12-24") return true;
  if (dia.slice(5, 7) !== "01") return false;
  let volta = `${dia.slice(0, 4)}-01-01`;
  while (semana(volta) !== 1 || feriado(volta)) volta = mais(volta, 1);
  return dia < volta;
};

const DIA = { dom: 0, seg: 1, ter: 2, qua: 3, qui: 4, sex: 5, sab: 6 };
const agendaDa = (t) => (t.agenda?.length ? t.agenda : String(t.diaSemana || "").split("/").map((dia) => ({ dia, hora: t.horario })))
  .map((i) => ({ dia: DIA[chave(i.dia).slice(0, 3)], hora: String(i.hora || "") })).filter((i) => i.dia !== undefined);

// Hora de Brasília: o servidor roda em UTC.
const proximaAula = (agenda, semAula, agora) => {
  const local = new Date(agora - 3 * 3600e3).toISOString(), hoje = local.slice(0, 10), hora = local.slice(11, 16);
  for (let i = 0; i < 60; i++) {
    const data = mais(hoje, i);
    if (feriado(data) || recesso(data) || (semAula || []).includes(data)) continue;
    const a = (agenda || []).filter((x) => x.dia === semana(data) && (i > 0 || x.hora.padStart(5, "0") > hora)).sort((x, y) => x.hora.localeCompare(y.hora))[0];
    if (a) return { data, hora: a.hora };
  }
  return null;
};

// O aviso vem da última aula DADA na turma atual que esteja na sequência,
// mesmo que este aluno tenha faltado: é justamente ele quem mais precisa.
const montarAviso = ({ turma, aulas, codigos, idDoLpg, semLinks, nivelNaData }) => {
  if (!turma || !String(turma.status || "").startsWith("ativa")) return null;
  const dadas = aulas.filter((a) => a.turmaId === turma.id && !a.todosAusentes && !a.remarcada)
    .sort((x, y) => y.data.localeCompare(x.data) || (y.sessao || 1) - (x.sessao || 1));
  for (const a of dadas) {
    const estudar = passoDaAula({ nivel: nivelNaData(turma, a.data), conteudo: semLinks(a.conteudo), daAula: codigos[idDoLpg(a)]?.passo });
    if (estudar) return { id: a.id, estudar, emSeguida: seguinte(estudar, turma.nivel), aulaDe: a.data, agenda: agendaDa(turma), semAula: turma.datasSemAula || [] };
  }
  return null;
};

module.exports = { montarAviso, proximaAula, passoDaAula, feriado, recesso };
