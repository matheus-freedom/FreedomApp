// ============================================================
// FREEDOMAPP — Scheduled Function: push-aulas
// Todo dia às 18h (Brasília), lembra quem tem aula AMANHÃ de abrir o app
// e estudar o step. Só para quem ligou a notificação no celular, e uma vez
// por aula. O horário fica em netlify.toml.
// ============================================================
const { hasFirebaseEnv, initFirebase } = require("./lib/server-base");
const { proximaAula } = require("./lib/step-da-aula");
const { enviarPara } = require("./lib/push");

const DIA = 24 * 3600e3;
const diaDe = (ms) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 10); // Brasília
const horaBR = (h) => { const [a, m] = String(h || "").split(":"); return a ? `${parseInt(a, 10)}h${m && m !== "00" ? m : ""}` : ""; };

const lembrar = async (db, agora = Date.now()) => {
  const amanha = diaDe(agora + DIA);
  const quem = (await db.collection("push_tokens").get()).docs.filter((d) => Object.keys(d.data().aparelhos || {}).length && d.data().lembreteDe !== amanha);
  let enviados = 0;
  for (let i = 0; i < quem.length; i += 20) {
    await Promise.all(quem.slice(i, i + 20).map(async (d) => {
      try {
        const [aulas, vinculo] = await Promise.all([db.collection("aluno_aulas").doc(d.id).get(), db.collection("aluno_vinculos").doc(d.id).get()]);
        const aviso = vinculo.exists && aulas.exists && aulas.data().aviso;
        const prox = aviso && proximaAula(aviso.agenda, aviso.semAula, agora);
        if (!prox || prox.data !== amanha) return;
        const h = horaBR(prox.hora);
        const n = await enviarPara(d.ref, d.data().aparelhos, {
          titulo: `Amanhã tem aula${h ? ` às ${h}` : ""}`, corpo: "Seu step já está separado. Que tal praticar agora?", abrir: "inicio",
        });
        if (n) { enviados++; await d.ref.update({ lembreteDe: amanha }); }
      } catch (e) { console.error("[push-aulas] um aluno falhou:", e?.code || e?.message); }
    }));
  }
  return enviados;
};

exports.handler = async () => {
  if (!hasFirebaseEnv()) return { statusCode: 500 };
  const { db } = initFirebase();
  console.log("[push-aulas] lembretes enviados:", await lembrar(db));
  return { statusCode: 200 };
};
exports._internals = { lembrar };
