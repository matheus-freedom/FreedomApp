// ============================================================
// FREEDOMAPP — lib/moderacao
// Regras das mensagens entre alunos. Só cálculo, sem banco.
//
// As lojas exigem, em app com conversa entre pessoas: filtro do que é
// ofensivo, denúncia, bloqueio e um contato público. E há crianças entre
// os alunos, então a idade também decide quem pode escrever para quem.
// ============================================================

// Letras repetidas, acentos e trocas como "p0rr4" caem na mesma palavra.
const TROCAS = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "@": "a", $: "s" };
const base = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const palavras = (t) => base(t).replace(/[013457@$]/g, (c) => TROCAS[c]).split(/[^a-z]+/).filter(Boolean).map((p) => p.replace(/(.)\1+/g, "$1"));

// Escritas já sem letra repetida ("porra" -> "pora"). Palavra inteira, para
// não barrar "assassin", "class" ou "Scunthorpe".
const PROIBIDAS = new Set([
  "pora", "caralho", "caralhos", "buceta", "bucetas", "xoxota", "cuzao", "cuzona", "arombado", "arombada", "foder", "fodase", "foda", "fodido", "fodida",
  "puta", "putas", "puto", "putaria", "putinha", "vagabunda", "vadia", "viado", "viados", "viadinho", "bicha", "boiola", "sapatao", "traveco",
  "piranha", "rapariga", "corno", "corna", "otario", "otaria", "retardado", "retardada", "mongol", "mongoloide", "macaco", "macaca", "crioulo", "crioula",
  "piroca", "punheta", "boquete", "gozar", "siririca", "estupro", "estuprar", "pedofilo", "nudes", "nude", "pelada", "pelado",
  "fuck", "fucker", "fucking", "fucked", "motherfucker", "shit", "bulshit", "bitch", "bitches", "ashole", "cunt", "dick", "cock", "pusy", "whore", "slut",
  "nigger", "niger", "niga", "fagot", "fag", "retard", "retarded", "porn", "porno", "rape", "blowjob", "vsf", "vtnc", "fdp", "pqp", "tnc", "kys",
]);
const FRASES = [/\bse mata\b/, /\bvai morrer\b/, /\bte mat(o|ar)\b/, /\bvou te bater\b/, /\bkill your ?self\b/, /\bfilh[oa] da put/, /\bmanda (uma )?foto (sua )?(sem|de calcinha|de cueca|pelad)/];

const ofensivo = (texto) => {
  const t = base(texto);
  return palavras(texto).some((p) => PROIBIDAS.has(p)) || FRASES.some((f) => f.test(t));
};

// Telefone, link, e-mail ou perfil de outra rede: fora da conversa de menor.
const CONTATO = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|br|net|me|app|gg)\b|[^\s@]+@[^\s@]+\.[a-z]{2,}|\b(insta(gram)?|whats(app)?|zap|discord|snap(chat)?|tiktok|telegram)\b)/i;
const temContato = (texto) => CONTATO.test(base(texto)) || String(texto || "").replace(/[\s().-]/g, "").match(/\+?\d{8,}/) !== null;

// Idade a partir de users_private.age: data (AAAA-MM-DD) ou o número das
// contas antigas. Datas cortadas pelo erro de dez/2026 ("200", "199") e
// campos vazios contam como desconhecida.
const idade = (age, agora = Date.now()) => {
  const t = String(age || "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) {
    const h = new Date(agora - 3 * 3600e3);
    const antes = h.getUTCMonth() + 1 < +m[2] || (h.getUTCMonth() + 1 === +m[2] && h.getUTCDate() < +m[3]);
    const anos = h.getUTCFullYear() - +m[1] - (antes ? 1 : 0);
    return anos >= 0 && anos < 120 ? anos : null;
  }
  return /^\d{1,3}$/.test(t) && +t >= 3 && +t < 110 ? +t : null;
};

// Quem pode escrever para quem:
//   - menor de 13: não troca mensagens com colegas;
//   - de 13 a 17: só com quem segue ou é seguido (pedido aceito);
//   - adulto com adulto: livre.
// A escola (admin) fala com todos. Devolve o motivo, ou null se pode.
const impedimento = ({ eu, outro, conectados }) => {
  if (eu.admin || outro.admin) return null;
  if ([eu.idade, outro.idade].some((i) => i !== null && i < 13)) return eu.idade !== null && eu.idade < 13 ? "crianca" : "indisponivel";
  if ([eu.idade, outro.idade].some((i) => i !== null && i < 18) && !conectados) return "conectar";
  return null;
};
const TEXTO = {
  crianca: "As mensagens entre colegas são para maiores de 13 anos. Fale com a escola pelo WhatsApp.",
  indisponivel: "Esta pessoa não recebe mensagens.",
  conectar: "Para conversar, um de vocês precisa seguir o outro e o pedido ser aceito.",
  bloqueio: "Esta pessoa não recebe mensagens.",
  ofensivo: "Sua mensagem tem palavras que não usamos aqui. Escreva de outro jeito.",
  contato: "Não envie telefone, link nem perfil de outras redes nesta conversa.",
};

const MOTIVOS = ["ofensa", "conteudo_sexual", "assedio", "spam", "outro"];

module.exports = { ofensivo, temContato, idade, impedimento, TEXTO, MOTIVOS };
