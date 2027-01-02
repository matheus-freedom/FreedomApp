// ============================================================
// FREEDOMAPP — Function: fr-recomeco
// ------------------------------------------------------------
// Recomeço das Freedom Coins no lançamento da v2 (03/01/2027).
//
// POR QUE EXISTE: até dezembro de 2026 as FR$ não valiam dinheiro.
// A partir da v2 elas compram cupom de desconto na mensalidade (a
// loja abre em 01/02/2027). Decisão do Matheus (29/12): no lançamento
// da v2 o saldo de TODOS volta a zero, e só as moedas ganhas dali em
// diante contam. O XP não muda.
//
// Ações (só o administrador, conferido pelo token de login):
//   simular  → conta quantos saldos e apostas seriam zerados. Não grava nada.
//   zerar    → guarda uma cópia do saldo de cada aluno em
//              fr_recomeco_2027/{uid}, zera gamification.frBalance e
//              zera a aposta dos duelos ainda abertos (convidado ou em
//              andamento), guardando a aposta antiga em
//              fr_recomeco_2027_duelos/{id}. Exige confirmacao "ZERAR".
//   desfazer → devolve a cada aluno o saldo guardado, SOMANDO ao que ele
//              ganhou depois do recomeço, e devolve a aposta dos duelos
//              que ainda estão abertos. Exige confirmacao "DESFAZER".
//
// Segurança e idempotência:
//   - Quem chama precisa ser admin (lido do banco, não do navegador).
//   - O marcador fr_recomeco_meta/2027 impede zerar duas vezes.
//   - Se uma execução cair no meio, rodar de novo continua de onde
//     parou: quem já tem cópia guardada não é copiado de novo (senão a
//     segunda passada guardaria "0" por cima do saldo verdadeiro).
//   - As coleções novas não têm regra no firestore.rules, então o
//     navegador não lê nem escreve nelas; só o servidor.
//
// Limite conhecido: um aluno que ganhe moedas no exato segundo do
// recomeço pode ter esse ganho zerado junto. Por isso o botão deve ser
// apertado no lançamento, antes de avisar os alunos.
// ============================================================

const {
  buildHeaders, hasFirebaseEnv, initFirebase, HttpError, verifyCaller, isAdminDoc, respond,
} = require("./lib/server-base");

const ANO = "2027";
const COL_SALDOS = `fr_recomeco_${ANO}`;
const COL_DUELOS = `fr_recomeco_${ANO}_duelos`;
const META = () => ["fr_recomeco_meta", ANO];
const STATUS_ABERTOS = ["invited", "active"];
const LOTE = 400; // o Firestore aceita até 500 escritas por lote
// Trava de data: o endereço de teste da v2 usa o banco de PRODUÇÃO, então
// sem esta trava um clique antes da hora zeraria os saldos de verdade.
// Zerar só funciona a partir do lançamento (03/01/2027, 00:00 de Brasília).
// Se o lançamento mudar de data, mude aqui. Simular e desfazer não travam.
const LIBERADO_EM = Date.parse("2027-01-03T00:00:00-03:00");

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// Grava em lotes de até LOTE operações. Cada item de `grupos` é uma
// lista de operações que precisam ir JUNTAS (ex.: guardar a cópia do
// saldo e zerar o saldo): um grupo nunca é dividido entre dois lotes.
const gravarEmLotes = async (db, grupos) => {
  let batch = db.batch(), n = 0;
  for (const grupo of grupos) {
    if (n > 0 && n + grupo.length > LOTE) { await batch.commit(); batch = db.batch(); n = 0; }
    for (const op of grupo) {
      if (op.tipo === "set") batch.set(op.ref, op.dados);
      else batch.update(op.ref, op.dados);
      n++;
    }
  }
  if (n > 0) await batch.commit();
};

const lerTudo = async (db) => {
  const [usuarios, copias, abertos] = await Promise.all([
    db.collection("users").get(),
    db.collection(COL_SALDOS).get(),
    Promise.all(STATUS_ABERTOS.map((s) => db.collection("duels").where("status", "==", s).get())),
  ]);
  // Cópia marcada como desfeita não conta: num novo recomeço ela é regravada.
  const jaCopiados = new Set(copias.docs.filter((d) => !d.data().desfeito).map((d) => d.id));
  const duelos = abertos.flatMap((q) => q.docs).filter((d) => (Number(d.data().stake) || 0) > 0);
  return { usuarios: usuarios.docs, copias: copias.docs, jaCopiados, duelos };
};

const simular = async (db) => {
  const { usuarios, duelos } = await lerTudo(db);
  let alunos = 0, total = 0, maior = 0;
  for (const u of usuarios) {
    const saldo = round2(u.data().gamification && u.data().gamification.frBalance);
    if (saldo !== 0) { alunos++; total += saldo; maior = Math.max(maior, saldo); }
  }
  const emApostas = duelos.reduce((s, d) => s + (Number(d.data().stake) || 0) * 2, 0);
  const meta = await db.collection(META()[0]).doc(META()[1]).get();
  return {
    alunosComSaldo: alunos, totalFr: round2(total), maiorSaldo: round2(maior),
    duelosComAposta: duelos.length, frEmApostas: round2(emApostas),
    totalContas: usuarios.length, estado: meta.exists ? meta.data() : null,
  };
};

const zerar = async (db, callerUid, now) => {
  const metaRef = db.collection(META()[0]).doc(META()[1]);
  const meta = await metaRef.get();
  if (meta.exists && meta.data().status === "feito") {
    return { jaFeito: true, estado: meta.data() };
  }
  await metaRef.set({ status: "rodando", iniciadoEm: now, por: callerUid }, { merge: true });

  const { usuarios, jaCopiados, duelos } = await lerTudo(db);
  const ops = [];
  let alunos = 0, total = 0;
  for (const u of usuarios) {
    const saldo = round2(u.data().gamification && u.data().gamification.frBalance);
    if (jaCopiados.has(u.id)) {
      // Já foi copiado numa execução anterior que caiu: só garante o zero.
      if (saldo !== 0) ops.push([{ tipo: "update", ref: u.ref, dados: { "gamification.frBalance": 0 } }]);
      continue;
    }
    if (saldo === 0) continue;
    alunos++; total += saldo;
    ops.push([
      { tipo: "set", ref: db.collection(COL_SALDOS).doc(u.id), dados: { antes: saldo, em: now } },
      { tipo: "update", ref: u.ref, dados: { "gamification.frBalance": 0 } },
    ]);
  }
  let apostas = 0;
  for (const d of duelos) {
    const stake = Number(d.data().stake) || 0;
    apostas++;
    ops.push([
      { tipo: "set", ref: db.collection(COL_DUELOS).doc(d.id), dados: { stakeAntes: stake, status: d.data().status, em: now } },
      { tipo: "update", ref: d.ref, dados: { stake: 0 } },
    ]);
  }
  await gravarEmLotes(db, ops);

  const estado = { status: "feito", iniciadoEm: (meta.exists && meta.data().iniciadoEm) || now, feitoEm: now, por: callerUid, alunos, totalFr: round2(total), duelos: apostas };
  await metaRef.set(estado);
  return { jaFeito: false, estado };
};

const desfazer = async (db, callerUid, now) => {
  const metaRef = db.collection(META()[0]).doc(META()[1]);
  const meta = await metaRef.get();
  if (!meta.exists || meta.data().status !== "feito") throw new HttpError(400, "Não há recomeço feito para desfazer.");

  const [usuarios, copias, copiasDuelos] = await Promise.all([
    db.collection("users").get(),
    db.collection(COL_SALDOS).get(),
    db.collection(COL_DUELOS).get(),
  ]);
  const atual = new Map(usuarios.docs.map((u) => [u.id, u]));
  const ops = [];
  let alunos = 0, total = 0;
  for (const c of copias.docs) {
    const { antes, desfeito } = c.data();
    const u = atual.get(c.id);
    if (desfeito || !u) continue;
    const agora = round2(u.data().gamification && u.data().gamification.frBalance);
    ops.push([
      { tipo: "update", ref: u.ref, dados: { "gamification.frBalance": round2(agora + antes) } },
      { tipo: "update", ref: c.ref, dados: { desfeito: true, desfeitoEm: now } },
    ]);
    alunos++; total += antes;
  }
  let duelos = 0;
  for (const c of copiasDuelos.docs) {
    const { stakeAntes, desfeito } = c.data();
    if (desfeito) continue;
    const dRef = db.collection("duels").doc(c.id);
    const d = await dRef.get();
    // Só devolve a aposta de duelo que ainda não terminou; os que
    // terminaram já pagaram (sem aposta) e não dá para refazer a partida.
    const grupo = [{ tipo: "update", ref: c.ref, dados: { desfeito: true, desfeitoEm: now } }];
    if (d.exists && STATUS_ABERTOS.includes(d.data().status)) {
      grupo.push({ tipo: "update", ref: dRef, dados: { stake: stakeAntes } });
      duelos++;
    }
    ops.push(grupo);
  }
  await gravarEmLotes(db, ops);
  const estado = { ...meta.data(), status: "desfeito", desfeitoEm: now, desfeitoPor: callerUid, devolvidos: alunos, totalDevolvido: round2(total), duelosDevolvidos: duelos };
  await metaRef.set(estado);
  return { estado };
};

exports._internals = { simular, zerar, desfazer, round2, COL_SALDOS, COL_DUELOS, LIBERADO_EM };

exports.handler = async (event) => {
  const headers = buildHeaders(event.headers.origin || "");
  const reply = respond(headers);
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  if (event.httpMethod !== "POST") return reply(405, { error: "Método não permitido" });
  if (!hasFirebaseEnv()) return reply(500, { error: "Configuração de servidor incompleta." });

  const { db, auth } = initFirebase();
  try {
    const decoded = await verifyCaller(auth, event);
    const callerSnap = await db.collection("users").doc(decoded.uid).get();
    if (!isAdminDoc(callerSnap.exists ? callerSnap.data() : null)) throw new HttpError(403, "Só o administrador pode fazer isso.");

    let body;
    try { body = JSON.parse(event.body || "{}"); } catch { throw new HttpError(400, "JSON inválido."); }
    const now = Date.now();

    if (body.action === "simular") return reply(200, await simular(db));
    if (body.action === "zerar") {
      if (body.confirmacao !== "ZERAR") throw new HttpError(400, 'Para zerar, confirme digitando ZERAR.');
      if (now < LIBERADO_EM && process.env.FR_RECOMECO_IGNORAR_DATA !== "1") {
        throw new HttpError(400, "O recomeço só pode ser feito a partir de 03/01/2027, no lançamento do app novo.");
      }
      return reply(200, await zerar(db, decoded.uid, now));
    }
    if (body.action === "desfazer") {
      if (body.confirmacao !== "DESFAZER") throw new HttpError(400, 'Para desfazer, confirme digitando DESFAZER.');
      return reply(200, await desfazer(db, decoded.uid, now));
    }
    throw new HttpError(400, "Ação desconhecida.");
  } catch (e) {
    if (e instanceof HttpError) return reply(e.status, { error: e.message });
    console.error("fr-recomeco:", e);
    return reply(500, { error: "Erro no servidor. Pode tentar de novo: o recomeço continua de onde parou, sem repetir ninguém." });
  }
};
