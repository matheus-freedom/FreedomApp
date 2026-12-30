// ============================================================
// FREEDOMAPP — lib/push
// Notificação no celular (Firebase Cloud Messaging). Só funciona no app
// das lojas; no site ninguém tem aparelho registrado e nada é enviado.
//
// push_tokens/{uid} = { aparelhos: { [id]: { token, plataforma, em } }, lembreteDe }
// Coleção fechada ao navegador (firestore.rules).
// ============================================================
const { getMessaging } = require("firebase-admin/messaging");
const { hashKey, FieldValue } = require("./server-base");

const MORTOS = ["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"];
const idDoAparelho = (token) => hashKey(token).slice(0, 24);

// Envia para todos os aparelhos do aluno e esquece os que desinstalaram o app.
const enviarPara = async (ref, aparelhos, { titulo, corpo, abrir }) => {
  const lista = Object.entries(aparelhos || {});
  if (!lista.length) return 0;
  const r = await getMessaging().sendEachForMulticast({
    tokens: lista.map(([, a]) => a.token), notification: { title: titulo, body: corpo }, data: { abrir: abrir || "" },
    android: { priority: "high", notification: { channelId: "aulas" } }, apns: { payload: { aps: { sound: "default" } } },
  });
  const fora = {};
  r.responses.forEach((x, i) => { if (!x.success && MORTOS.includes(x.error?.code)) fora[`aparelhos.${lista[i][0]}`] = FieldValue.delete(); });
  if (Object.keys(fora).length) await ref.update(fora);
  return r.successCount;
};

module.exports = { enviarPara, idDoAparelho };
