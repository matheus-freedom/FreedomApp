// ============================================================
// Endereço do próprio site, para uma function chamar outra
// (as background functions de áudio, duelo, Fred explica...).
// ------------------------------------------------------------
// process.env.URL é SEMPRE o endereço de produção. Num deploy de
// teste (deploy preview do PR da v2) isso fazia a function de teste
// chamar a background function de PRODUÇÃO — que roda o código
// antigo. Resultado: o que testávamos no endereço de teste não era
// o código novo. Aqui, fora da produção, usamos o endereço do
// próprio deploy (DEPLOY_PRIME_URL).
// ============================================================
const siteBaseUrl = () => {
  const prime = process.env.DEPLOY_PRIME_URL || "";
  const ctx = process.env.CONTEXT || "";
  const foraDaProducao = ctx === "deploy-preview" || ctx === "branch-deploy" || /\/\/deploy-preview-\d+--/.test(prime);
  if (foraDaProducao && prime) return prime;
  return process.env.URL || prime || process.env.DEPLOY_URL || "";
};

module.exports = { siteBaseUrl };
