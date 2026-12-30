// ============================================================
// Chamadas da Gestão -> "Minhas aulas" do aluno. Só cálculo.
// As observações da chamada são internas e NUNCA entram aqui: o que o
// professor escreve para o aluno ler fica no campo `recado`.
// ============================================================
const { montarAviso } = require("./step-da-aula");

const LINK = /(?:freedomlpg\.netlify\.app|freedom\.app\.br\/lpg)\/?#?\/?(?:lesson|classroom|worksheet)\/([a-z0-9-]{8,60})/i;
const semLinks = (t) => String(t || "").replace(/https?:\/\/\S+/g, " ").replace(/\s+/g, " ").trim();
const idDoLpg = (a) => {
  if (a.lpg && /^[a-z0-9-]{8,60}$/i.test(a.lpg.id || "")) return a.lpg.id;
  for (const t of [a.conteudo, a.homework, a.observacoes]) { const m = String(t || "").match(LINK); if (m) return m[1]; }
  return null;
};

const nivelNaData = (t, data) => {
  const hist = [...(t.historicoNiveis || [])].sort((a, b) => (a.ate || "").localeCompare(b.ate || ""));
  const p = hist.find((h) => data <= h.ate);
  return ((p ? p.nivel : t.nivel) || "").trim() || null;
};
const rotulo = (t) => (t.agenda && t.agenda.length
  ? t.agenda.map((i) => `${i.dia} ${i.hora}`).join(" / ") : `${t.diaSemana || ""} ${t.horario || ""}`.trim());

const STATUS = { P: "presente", A: "falta", J: "justificada" };

// presencas: as do aluno · aulas: Map(id -> aula) · turmas: Map(id -> turma)
// codigos: { idDaAulaNoLpg: { codigo, titulo } }
const montarAulas = ({ presencas, aulas, turmas, codigos, turmaAtual, agora }) => {
  const conta = { P: 0, A: 0, J: 0 };
  const lista = [];
  for (const p of presencas) {
    if (!STATUS[p.status]) continue;
    conta[p.status]++;
    const a = aulas.get(p.aulaId), t = turmas.get(p.turmaId) || {};
    const lpg = a && codigos[idDoLpg(a)];
    // Turma inteira faltou ou remarcou: não houve aula, então não há conteúdo.
    const houve = a && !a.todosAusentes && !a.remarcada;
    lista.push(JSON.parse(JSON.stringify({
      id: p.aulaId, data: p.data, status: STATUS[p.status], reposicao: p.reposicao || undefined, sessao: a?.sessao === 2 ? 2 : undefined,
      nivel: nivelNaData(t, p.data) || undefined, professor: t.professorNome ? t.professorNome.split(" ")[0] : undefined,
      ...(houve ? {
        tema: semLinks(a.conteudo).slice(0, 200) || undefined, titulo: lpg?.titulo || a.lpg?.titulo || undefined, codigo: lpg?.codigo,
        homework: semLinks(a.homework).slice(0, 1500) || undefined, recado: String(a.recado || "").trim().slice(0, 1500) || undefined,
      } : {}),
    })));
  }
  lista.sort((x, y) => y.data.localeCompare(x.data) || (y.sessao || 1) - (x.sessao || 1));
  const total = conta.P + conta.A + conta.J;
  return {
    turma: turmaAtual ? { nome: rotulo(turmaAtual), nivel: turmaAtual.nivel || null, professor: turmaAtual.professorNome || null } : null,
    // Mesma conta da ficha do aluno na Gestão.
    frequencia: { presencas: conta.P, faltas: conta.A, justificadas: conta.J, total, percentual: total ? Math.round((conta.P / total) * 100) : null },
    aulas: lista.slice(0, 400), atualizadoEm: agora,
    aviso: montarAviso({ turma: turmaAtual, aulas: [...aulas.values()], codigos, idDoLpg, semLinks, nivelNaData }),
  };
};

// ── Ligar a conta do app ao aluno da Gestão ──────────────────
const LIGACOES = ["de", "da", "do", "das", "dos", "e"];
const palavras = (n) => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter((p) => p && !LIGACOES.includes(p));
const mail = (e) => String(e || "").trim().toLowerCase();
// 0 = não combina · 1 = só o primeiro nome · 2+ = nome e sobrenome(s)
const combina = (a, b) => {
  const [curto, longo] = [palavras(a), palavras(b)].sort((x, y) => x.length - y.length);
  if (!curto.length || curto[0] !== longo[0]) return 0;
  return curto.slice(1).every((p) => longo.includes(p)) ? curto.length : 0;
};

// Só sugere: quem confirma é uma pessoa da gestão. O nome no app foi
// digitado pelo próprio aluno, e errar aqui mostraria a frequência de um
// aluno para outro.
const sugerir = (contas, alunos) => contas.map((c) => {
  const porEmail = mail(c.email) ? alunos.filter((a) => mail(a.email) === mail(c.email)) : [];
  if (porEmail.length === 1 && combina(c.nome, porEmail[0].nome)) return { ...c, sugestao: porEmail[0].id, motivo: "e-mail e nome", certa: true };
  const notas = alunos.map((a) => ({ a, n: combina(c.nome, a.nome) })).filter((x) => x.n).sort((x, y) => y.n - x.n);
  const melhor = notas[0];
  if (!melhor) return { ...c, sugestao: porEmail.length === 1 ? porEmail[0].id : null, motivo: porEmail.length === 1 ? "só o e-mail" : null, certa: false };
  const unica = notas.filter((x) => x.n === melhor.n).length === 1;
  const outraConta = contas.some((o) => o.uid !== c.uid && combina(o.nome, melhor.a.nome) >= melhor.n);
  return { ...c, sugestao: unica ? melhor.a.id : null, motivo: melhor.n >= 2 ? "nome e sobrenome" : "só o primeiro nome", certa: unica && !outraConta && melhor.n >= 2 };
});

module.exports = { montarAulas, sugerir, combina, idDoLpg, semLinks };
