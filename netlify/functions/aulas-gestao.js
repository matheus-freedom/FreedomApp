// ============================================================
// FREEDOMAPP — Function: aulas-gestao
// ------------------------------------------------------------
// Recebe da Freedom Gestão as aulas e a frequência dos alunos que têm
// conta no app. Quem chama é a Gestão, com o token de quem está logado
// LÁ: os dados são lidos com esse token (valem as regras da Gestão) e o
// app não guarda nenhuma chave dela.
//
// Pedido: { tokenGestao, acao, ... }
//   contas                     contas do app, com a sugestão de aluno (gestão)
//   ligar { pares }            [{ uid, alunoId }]; alunoId vazio desliga (gestão)
//   turma { turmaId }          atualiza os alunos dessa turma (equipe)
//   todos                      atualiza todos os ligados (gestão)
//
// aluno_vinculos/{uid} = { alunoId }   aluno_aulas/{uid} = o que o aluno vê
// Fechadas para o navegador: o aluno lê por minhas-aulas.js, só as dele.
// ============================================================
const { initializeApp, getApps } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { initFirebase, HttpError, isAdminDoc } = require("./lib/server-base");
const { montarAulas, sugerir, idDoLpg } = require("./lib/aulas-core");

const PROJETO = "freedom-gestao";
const BANCO = `https://firestore.googleapis.com/v1/projects/${PROJETO}/databases/(default)/documents`;
const LPG = "https://freedomlpg.netlify.app/.netlify/functions/aula-aluno";
const ORIGENS = ["https://freedom-gestao.netlify.app", "https://gestao.freedom.app.br"];
const GESTAO = ["dono", "secretaria"], EQUIPE = [...GESTAO, "professor"];

const valor = (v) => {
  if (!v || "nullValue" in v) return null;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(valor);
  if ("mapValue" in v) return objeto(v.mapValue.fields);
  return Object.values(v)[0];
};
const objeto = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, valor(v)]));

const leitor = (token) => {
  const pedir = async (caminho, corpo) => {
    const res = await fetch(BANCO + caminho, {
      method: corpo ? "POST" : "GET", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: corpo && JSON.stringify(corpo),
    });
    if (res.status === 404) return null;
    if (!res.ok) { console.error("[aulas-gestao] leitura:", caminho, res.status); throw new HttpError(res.status === 403 ? 403 : 503, "Não consegui ler os dados da Gestão agora."); }
    return res.json();
  };
  const buscar = async (colecao, campos, filtro) => {
    const r = await pedir(":runQuery", { structuredQuery: {
      from: [{ collectionId: colecao }], select: { fields: campos.map((fieldPath) => ({ fieldPath })) },
      ...(filtro ? { where: { fieldFilter: { field: { fieldPath: filtro[0] }, op: "EQUAL", value: { stringValue: filtro[1] } } } } : {}),
    } });
    return r.filter((x) => x.document).map((x) => ({ ...objeto(x.document.fields), id: x.document.name.split("/").pop() }));
  };
  const um = async (colecao, id) => { const d = await pedir(`/${colecao}/${encodeURIComponent(id)}`); return d && { ...objeto(d.fields), id }; };
  return { buscar, um };
};

const CAMPOS_AULA = ["turmaId", "data", "sessao", "conteudo", "homework", "observacoes", "recado", "lpg", "todosAusentes", "remarcada"];
const lote = async (itens, n, f) => { for (let i = 0; i < itens.length; i += n) await Promise.all(itens.slice(i, i + n).map(f)); };

const atualizar = async (db, ler, token, vinculos) => {
  if (!vinculos.length) return 0;
  // Tudo do aluno, em todas as turmas por que ele passou.
  const dados = new Map(), turmaIds = new Set();
  await lote(vinculos, 10, async (v) => {
    const [presencas, matriculas] = await Promise.all([
      ler.buscar("presencas", ["aulaId", "turmaId", "alunoId", "data", "status", "reposicao"], ["alunoId", v.alunoId]),
      ler.buscar("matriculas", ["turmaId", "dataEntrada", "dataSaida"], ["alunoId", v.alunoId]),
    ]);
    const atual = matriculas.filter((m) => !m.dataSaida).sort((a, b) => (b.dataEntrada || "").localeCompare(a.dataEntrada || ""))[0];
    dados.set(v.uid, { presencas, atual });
    presencas.forEach((p) => turmaIds.add(p.turmaId));
    if (atual) turmaIds.add(atual.turmaId);
  });
  const turmas = new Map(), aulas = new Map();
  await lote([...turmaIds].filter(Boolean), 10, async (id) => {
    const [t, as] = await Promise.all([ler.um("turmas", id), ler.buscar("aulas", CAMPOS_AULA, ["turmaId", id])]);
    if (t) turmas.set(id, t);
    as.forEach((a) => aulas.set(a.id, a));
  });

  // Só pede ao LPG as aulas que estes alunos tiveram e as da turma atual.
  const ids = new Set();
  for (const { presencas } of dados.values()) presencas.forEach((p) => { const a = aulas.get(p.aulaId), id = a && idDoLpg(a); if (id) ids.add(id); });
  const atuais = new Set([...dados.values()].map((d) => d.atual?.turmaId));
  for (const a of aulas.values()) { const id = atuais.has(a.turmaId) && idDoLpg(a); if (id) ids.add(id); }
  let codigos = {};
  if (ids.size) {
    try {
      const res = await fetch(LPG, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tokenGestao: token, ids: [...ids] }) });
      if (!res.ok) throw new Error(`status ${res.status}`);
      codigos = (await res.json()).codigos || {};
    } catch (e) {
      // LPG fora do ar: não apaga os links que o aluno já tinha.
      console.error("[aulas-gestao] LPG:", e.message);
      throw new HttpError(503, "O LPG não respondeu. Nada foi alterado; tente de novo em instantes.");
    }
  }
  const agora = Date.now();
  await lote(vinculos, 20, async (v) => {
    const d = dados.get(v.uid);
    await db.collection("aluno_aulas").doc(v.uid).set(montarAulas({ presencas: d.presencas, aulas, turmas, codigos, turmaAtual: d.atual && turmas.get(d.atual.turmaId), agora }));
  });
  return vinculos.length;
};

exports.handler = async (event) => {
  const origem = event.headers?.origin || event.headers?.Origin;
  const headers = { "Content-Type": "application/json", "Cache-Control": "no-store", Vary: "Origin",
    ...(ORIGENS.includes(origem) ? { "Access-Control-Allow-Origin": origem, "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "POST" } : {}) };
  const reply = (statusCode, body) => ({ statusCode, headers, body: body ? JSON.stringify(body) : "" });
  if (event.httpMethod === "OPTIONS") return reply(204);
  if (event.httpMethod !== "POST") return reply(405, { error: "Método não permitido." });
  let body;
  try { body = JSON.parse(event.body) || {}; } catch { return reply(400, { error: "Pedido inválido." }); }

  try {
    const { db } = initFirebase();
    // Conferir um token da Gestão só precisa do nome do projeto dela.
    const app = getApps().find((a) => a.name === "gestao") || initializeApp({ projectId: PROJETO }, "gestao");
    let uid;
    try { ({ uid } = await getAuth(app).verifyIdToken(String(body.tokenGestao || ""))); } catch { throw new HttpError(401, "Sua sessão da Gestão expirou. Entre de novo."); }
    const ler = leitor(body.tokenGestao);
    const ficha = await ler.um("usuarios", uid);
    if (!ficha || ficha.ativo === false || !(body.acao === "turma" ? EQUIPE : GESTAO).includes(ficha.role)) throw new HttpError(403, "Seu acesso na Gestão não permite isso.");

    const vinculos = async () => (await db.collection("aluno_vinculos").get()).docs.map((d) => ({ uid: d.id, alunoId: d.data().alunoId }));

    if (body.acao === "turma") {
      if (!/^[\w-]{1,80}$/.test(body.turmaId || "")) return reply(400, { error: "Pedido inválido." });
      const daTurma = new Set((await ler.buscar("matriculas", ["alunoId"], ["turmaId", body.turmaId])).map((m) => m.alunoId));
      return reply(200, { atualizados: await atualizar(db, ler, body.tokenGestao, (await vinculos()).filter((v) => daTurma.has(v.alunoId))) });
    }
    if (body.acao === "todos") return reply(200, { atualizados: await atualizar(db, ler, body.tokenGestao, await vinculos()) });

    if (body.acao === "contas") {
      const [us, priv, vs, alunos] = await Promise.all([
        db.collection("users").get(), db.collection("users_private").get(), vinculos(), ler.buscar("alunos", ["nome", "email", "status"]),
      ]);
      const emails = new Map(priv.docs.map((d) => [d.id, d.data().email]));
      const ligadas = new Map(vs.map((v) => [v.uid, v.alunoId])), usados = new Set(vs.map((v) => v.alunoId));
      const contas = us.docs.map((d) => ({ uid: d.id, d: d.data() })).filter(({ d }) => !isAdminDoc(d) && (d.accessStatus ?? "approved") === "approved")
        .map(({ uid: u, d }) => ({ uid: u, nome: d.fullName || d.userName || d.username || "", usuario: d.username || "", email: emails.get(u) || d.email || "" }));
      return reply(200, {
        ligadas: contas.filter((c) => ligadas.has(c.uid)).map((c) => ({ ...c, alunoId: ligadas.get(c.uid) })),
        soltas: sugerir(contas.filter((c) => !ligadas.has(c.uid)), alunos.filter((a) => !usados.has(a.id))),
        alunos: alunos.map((a) => ({ id: a.id, nome: a.nome, status: a.status })).sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt")),
      });
    }

    if (body.acao === "ligar") {
      const pares = (Array.isArray(body.pares) ? body.pares : []).slice(0, 300).filter((p) => p && /^[\w-]{1,128}$/.test(p.uid || ""));
      const atuais = new Map((await vinculos()).map((v) => [v.uid, v.alunoId]));
      const novos = [];
      for (const { uid: conta, alunoId } of pares) {
        if (!alunoId) {
          await Promise.all(["aluno_vinculos", "aluno_aulas"].map((c) => db.collection(c).doc(conta).delete()));
          atuais.delete(conta);
          continue;
        }
        if ([...atuais].some(([u, a]) => a === alunoId && u !== conta)) throw new HttpError(409, "Um dos alunos já está ligado a outra conta.");
        const [perfil, aluno] = await Promise.all([db.collection("users").doc(conta).get(), ler.um("alunos", alunoId)]);
        if (!perfil.exists || !aluno) throw new HttpError(404, "Conta ou aluno não encontrado.");
        await db.collection("aluno_vinculos").doc(conta).set({ alunoId, ligadoPor: uid, em: Date.now() });
        atuais.set(conta, alunoId);
        novos.push({ uid: conta, alunoId });
      }
      return reply(200, { ligados: novos.length, atualizados: await atualizar(db, ler, body.tokenGestao, novos) });
    }
    return reply(400, { error: "Pedido inválido." });
  } catch (e) {
    if (e instanceof HttpError) return reply(e.status, { error: e.message });
    console.error("[aulas-gestao] erro inesperado:", e);
    return reply(500, { error: "Algo deu errado ao atualizar o FreedomApp." });
  }
};
