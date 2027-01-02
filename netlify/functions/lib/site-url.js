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

// Endereço a partir do próprio pedido (cabeçalho Host). Na hora de
// rodar, a function do endereço de teste nem sempre recebe CONTEXT e
// DEPLOY_PRIME_URL (são variáveis do build), e o siteBaseUrl caía no
// endereço de produção: em 30/12 a fred-vocab do teste disparava a
// fred-vocab-background da produção, que ainda não existe lá (404).
// Só aceita os endereços deste site; qualquer outro usa siteBaseUrl().
const HOSTS_DO_SITE = /^(?:[a-z0-9-]+--webfreedom\.netlify\.app|webfreedom\.netlify\.app|(?:www\.)?freedom\.app\.br)$/i;
const baseDoPedido = (event) => {
  const h = event && event.headers ? (event.headers["x-forwarded-host"] || event.headers.host || "") : "";
  const host = String(h).split(",")[0].trim().toLowerCase();
  if (host && HOSTS_DO_SITE.test(host)) return `https://${host}`;
  return siteBaseUrl();
};

module.exports = { siteBaseUrl, baseDoPedido, HOSTS_DO_SITE };
