// ════════════════════════════════════════════════════════════════
// FRED REAGE — o que o Fred fala e que cara ele faz a cada resposta
// ────────────────────────────────────────────────────────────────
// Pedido do Matheus: o Fred da v1 ia se empolgando conforme o aluno
// acertava (até a pose de mão na cabeça), e a v2 tinha perdido isso.
// Aqui a empolgação sobe em degraus: joinha → confetes → mão na
// cabeça → "mind blown" → pulando → troféu no 100%. No erro ele não
// chora logo de cara: primeiro um "ops", depois pensa junto, depois
// dá força.
//
// Personalidade: fala português com inglês no meio, do jeito que um
// professor animado fala com a turma ("3 seguidas? You are amazing!").
// O inglês fica entre asteriscos (*...*) nas frases: a tela mostra
// esse trecho em destaque e marca lang="en", para o leitor de tela
// pronunciar em inglês. O inglês é simples de propósito (aluno A1
// entende) e sempre correto: o Fred é professor de inglês.
//
// Frases sorteadas de listas fixas, sem IA: a reação precisa ser
// instantânea e acontece a cada clique. As últimas frases usadas não
// se repetem (memória da sessão).
// ════════════════════════════════════════════════════════════════

export type FredPose =
  | 'perfil' | 'feliz' | 'surpreso' | 'triste' | 'motivado' | 'professor'
  | 'joinha' | 'aplaudindo' | 'explodindo' | 'vibrando' | 'torcendo' | 'idolo' | 'ops' | 'forca';

export const FRED_POSE_IMG: Record<FredPose, string> = {
  perfil: '/fred/fred-perfil.webp',
  feliz: '/fred/fred-feliz.webp',
  surpreso: '/fred/fred-surpreso.webp',
  triste: '/fred/fred-triste.webp',
  motivado: '/fred/fred-motivado.webp',
  professor: '/fred/fred-professor.webp',
  joinha: '/fred/fred-joinha.webp',
  aplaudindo: '/fred/fred-aplaudindo.webp',
  explodindo: '/fred/fred-explodindo.webp',
  vibrando: '/fred/fred-vibrando.webp',
  torcendo: '/fred/fred-torcendo.webp',
  idolo: '/fred/fred-idolo.webp',
  ops: '/fred/fred-ops.webp',
  forca: '/fred/fred-forca.webp',
};

export interface MomentoResposta {
  acertou: boolean;
  /** Acertos seguidos contando esta resposta (0 se errou). */
  seguidas: number;
  /** Erros seguidos contando esta resposta (0 se acertou). */
  errosSeguidos: number;
  /** Sequência de acertos que existia ANTES desta resposta. */
  seguidasAntes: number;
  /** Erros seguidos que existiam ANTES desta resposta. */
  errosAntes: number;
  /** Índice da questão respondida (0 = primeira). */
  indice: number;
  total: number;
  /** Acertos no exercício contando esta resposta. */
  acertos: number;
}

export interface ReacaoFred {
  pose: FredPose;
  /** Frase com os trechos em inglês entre asteriscos. */
  fala: string;
  /** Nível de empolgação, de 0 (erro) a 5 (100%): a tela usa no tamanho e no brilho. */
  nivel: number;
}

type Balde = { pose: FredPose; nivel: number; frases: string[] };

const B: Record<string, Balde> = {
  inicio: { pose: 'joinha', nivel: 1, frases: [
    '*Nice!* Começou com o pé direito.',
    '*Good start*, {nome}!',
    'Boa! *That\'s the way.*',
    'Isso aí! *Easy peasy.*',
  ] },
  simples: { pose: 'joinha', nivel: 1, frases: [
    '*Yes!* Mandou bem.',
    '*Nice one*, {nome}!',
    'Isso! *Good job.*',
    'Certinho! *Well done.*',
  ] },
  volta1: { pose: 'joinha', nivel: 1, frases: [
    '*There you go!* Já se recuperou.',
    'Agora sim! *That\'s it*, {nome}!',
    '*Yes!* Voltou pro jogo.',
  ] },
  volta2: { pose: 'aplaudindo', nivel: 2, frases: [
    'Voltou com tudo! *That\'s the spirit!* 👏',
    'Eu sabia! *I knew you could do it!*',
    'Isso, {nome}! *Never give up!* 👏',
  ] },
  s2: { pose: 'joinha', nivel: 1, frases: [
    'Duas seguidas! *Good job!*',
    '*Two in a row!* Tá pegando o jeito.',
    'Mais uma! *Keep going*, {nome}.',
  ] },
  s3: { pose: 'feliz', nivel: 2, frases: [
    '3 seguidas? *You are amazing!* 🔥',
    'Três de três! *Look at you!*',
    '*Oh yeah!* 3 seguidas, {nome}!',
  ] },
  s4: { pose: 'feliz', nivel: 2, frases: [
    'Quatro! Não para não, *keep going!*',
    '*Four in a row!* Tá voando!',
    '*Oh my God!* Acertou mais uma!!',
  ] },
  s5: { pose: 'surpreso', nivel: 3, frases: [
    '*Oh my God!* 5 seguidas!! 🤯',
    'Cinco?! *No way!* Você tá impossível, {nome}!',
    '*Wow, wow, wow!* 5 seguidas!',
  ] },
  s6: { pose: 'surpreso', nivel: 3, frases: [
    '*Six in a row?!* Tô de cara!',
    'Seis! *I can\'t believe it!*',
    'Para tudo! 6 seguidas, {nome}! *Incredible!*',
  ] },
  s7: { pose: 'explodindo', nivel: 4, frases: [
    '{n} seguidas! *You\'re on fire!* 🔥🔥',
    '*Mind blown!* {n} seguidas!!',
    '{n} seguidas?! *You\'re a machine*, {nome}!',
  ] },
  s9: { pose: 'vibrando', nivel: 4, frases: [
    '{n} seguidas! *Unbelievable!*',
    '*{n} in a row!* Alguém para essa pessoa! 🚀',
    '*Legendary*, {nome}! {n} seguidas!',
  ] },
  suspense: { pose: 'torcendo', nivel: 4, frases: [
    '{n} de {n}... uma pra gabaritar! *No pressure!* 😬',
    'Última! Tô torcendo, *fingers crossed!* 🤞',
    'Só falta uma pros 100%. *You got this!*',
  ] },
  perfeito: { pose: 'idolo', nivel: 5, frases: [
    '100%?? Meu Deus, *you are unstoppable!* 👑',
    'Gabaritou! *Oh my God, you\'re a legend!* 🏆',
    '*Perfect score!* {nome}, *I\'m so proud of you!* 🏆',
  ] },
  fimBom: { pose: 'joinha', nivel: 1, frases: [
    'Fechou com chave de ouro! *Nice finish!*',
    'Terminou acertando! *Well done!*',
  ] },
  erro1: { pose: 'ops', nivel: 0, frases: [
    '*Oops!* Quase, {nome}. Lê a explicação e bora.',
    'Ops! Essa pegou. *No problem!*',
    'Quase! *Don\'t worry*, acontece.',
    'Hmm, *not this time*. Olha a explicação.',
  ] },
  quebrou: { pose: 'ops', nivel: 0, frases: [
    '*Oh no!* Lá se foi a sequência de {p}... *Let\'s go again!*',
    'Quebrou a sequência! *But hey*, {p} seguidas foi demais.',
  ] },
  quebrouGrande: { pose: 'triste', nivel: 0, frases: [
    '*Noooo!* {p} seguidas... 😢 Tudo bem, a gente recomeça. *You got this!*',
    'Ai, a sequência de {p}! 💔 *It\'s okay*, bora de novo.',
  ] },
  erro2: { pose: 'motivado', nivel: 0, frases: [
    'Duas difíceis seguidas. *Take a deep breath* e lê com calma.',
    'Calma, {nome}. *Step by step*, uma de cada vez.',
    'Hmm... *let\'s think together.* Lê a explicação com atenção.',
  ] },
  erro3: { pose: 'forca', nivel: 0, frases: [
    'Esse tópico é desafiador, mas *you got this!* 💪',
    '*Don\'t give up!* Cada erro aqui é aprendizado.',
    'Bora, {nome}! *I believe in you!* 💪',
  ] },
};

// Últimas frases mostradas nesta sessão do app (todas as telas).
const recentes: string[] = [];
const sortear = (frases: string[]): string => {
  const livres = frases.filter(f => !recentes.includes(f));
  const lista = livres.length ? livres : frases;
  const f = lista[Math.floor(Math.random() * lista.length)];
  recentes.push(f);
  if (recentes.length > 14) recentes.shift();
  return f;
};

/** Primeiro nome para o Fred chamar o aluno (sem @ do usuário). */
export const primeiroNome = (nome?: string | null): string => {
  const n = String(nome || '').trim().replace(/^@/, '').split(/\s+/)[0] || '';
  return n ? n.charAt(0).toUpperCase() + n.slice(1) : '';
};

const preencher = (frase: string, vars: { nome: string; n: number; p: number }) => {
  let f = frase.replace(/\{n\}/g, String(vars.n)).replace(/\{p\}/g, String(vars.p));
  // Sem nome conhecido, tira o vocativo sem deixar vírgula sobrando.
  if (vars.nome) f = f.replace(/\{nome\}/g, vars.nome);
  else f = f.replace(/,\s*\{nome\}/g, '').replace(/\{nome\},\s*/g, '').replace(/\{nome\}/g, '');
  return f.replace(/\s+([!?.])/g, '$1').replace(/\s{2,}/g, ' ').trim();
};

/** Escolhe a pose e a frase do Fred para a resposta que o aluno acabou de dar. */
export const reacaoDoFred = (m: MomentoResposta, nome?: string | null): ReacaoFred => {
  const ultima = m.indice >= m.total - 1;
  const perfeitoAteAqui = m.acertou && m.acertos === m.indice + 1;
  let balde: Balde;
  if (m.acertou) {
    if (ultima && perfeitoAteAqui && m.total >= 3) balde = B.perfeito;
    else if (perfeitoAteAqui && m.indice === m.total - 2 && m.total >= 5) balde = B.suspense;
    else if (m.errosAntes >= 2) balde = B.volta2;
    else if (m.errosAntes === 1) balde = B.volta1;
    else if (m.seguidas >= 9) balde = B.s9;
    else if (m.seguidas >= 7) balde = B.s7;
    else if (m.seguidas === 6) balde = B.s6;
    else if (m.seguidas === 5) balde = B.s5;
    else if (m.seguidas === 4) balde = B.s4;
    else if (m.seguidas === 3) balde = B.s3;
    else if (ultima) balde = B.fimBom;
    else if (m.seguidas === 2) balde = B.s2;
    else balde = m.indice === 0 ? B.inicio : B.simples;
  } else {
    if (m.seguidasAntes >= 5) balde = B.quebrouGrande;
    else if (m.seguidasAntes >= 3) balde = B.quebrou;
    else if (m.errosSeguidos >= 3) balde = B.erro3;
    else if (m.errosSeguidos === 2) balde = B.erro2;
    else balde = B.erro1;
  }
  return {
    pose: balde.pose,
    nivel: balde.nivel,
    fala: preencher(sortear(balde.frases), { nome: primeiroNome(nome), n: m.seguidas, p: m.seguidasAntes }),
  };
};

/** Pose e frase do Fred na tela de resultado, pela nota. */
export const reacaoDoResultado = (pct: number, nome?: string | null): ReacaoFred => {
  const vars = { nome: primeiroNome(nome), n: 0, p: 0 };
  if (pct >= 100) return { pose: 'idolo', nivel: 5, fala: preencher(sortear([
    '100%! *You are unstoppable*, {nome}! 👑',
    'Gabaritou! *Oh my God, what a legend!* 🏆',
  ]), vars) };
  if (pct >= 90) return { pose: 'vibrando', nivel: 4, fala: preencher(sortear([
    'Quase perfeito! *Amazing job*, {nome}!',
    '*Wow!* Você dominou esse tópico!',
  ]), vars) };
  if (pct >= 70) return { pose: 'feliz', nivel: 2, fala: preencher(sortear([
    'Muito bem! *Good job!* Mais um pouco e chega nos 100%.',
    '*Nice work*, {nome}! Tá evoluindo.',
  ]), vars) };
  if (pct >= 50) return { pose: 'forca', nivel: 1, fala: preencher(sortear([
    'Bom esforço! *Keep practicing*, uma revisão faz diferença.',
    '*Not bad*, {nome}! Bora treinar mais um pouco.',
  ]), vars) };
  return { pose: 'professor', nivel: 0, fala: preencher(sortear([
    'Esse tópico pede mais treino. *Let me help you!* O Fred explica.',
    '*Don\'t worry*, {nome}. Vamos revisar juntos?',
  ]), vars) };
};

/** Pose e frase do Fred no fim do checkpoint do Fred explica (passa com 60%). */
export const reacaoDoCheckpoint = (pct: number, nome?: string | null): ReacaoFred => {
  const vars = { nome: primeiroNome(nome), n: 0, p: 0 };
  if (pct >= 100) return { pose: 'idolo', nivel: 5, fala: preencher(sortear([
    '100%! *You nailed it*, {nome}! Esse tema é seu. 👑',
    'Gabaritou o checkpoint! *Oh my God, what a student!* 🏆',
  ]), vars) };
  if (pct >= 80) return { pose: 'vibrando', nivel: 4, fala: preencher(sortear([
    '*Amazing!* Esse tema tá ficando seu.',
    '*Great job*, {nome}! Agora é praticar pra virar automático.',
  ]), vars) };
  if (pct >= 60) return { pose: 'joinha', nivel: 1, fala: preencher(sortear([
    '*Good job!* Você pegou a ideia.',
    'Passou! *Well done*, {nome}. Dá uma olhada no que errou.',
  ]), vars) };
  return { pose: 'forca', nivel: 0, fala: preencher(sortear([
    'Quase lá! *Don\'t give up*: relê o resumo e tenta de novo.',
    '*Almost there*, {nome}! Olha o que errou e refaz o checkpoint.',
  ]), vars) };
};

/** Quebra a fala em pedaços: { texto, ingles } (o inglês vem entre asteriscos). */
export const pedacosDaFala = (fala: string): { texto: string; ingles: boolean }[] =>
  fala.split(/(\*[^*]+\*)/).filter(Boolean).map(p => p.startsWith('*') && p.endsWith('*') && p.length > 2
    ? { texto: p.slice(1, -1), ingles: true } : { texto: p, ingles: false });
