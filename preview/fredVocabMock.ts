// Prévia local: simula a function fred-vocab.
//   ?vocab=gerando  fica "preparando"   ?vocab=erro  falha
// Temas da Freedom A1 usam as palavras do piloto (com figuras); os outros,
// uma aula de exemplo de escritório (sem figuras, para ver o cartão de texto).
import PILOTO from '../public/vocab/freedom-a1.json';
import { vocabId } from '../vocab';
import type { VocabLesson } from '../vocab';
export type { VocabProgress, VocabGet, VocabResultado } from '../services/fredVocabApi';

const qp = new URLSearchParams(location.search);
const quiz = [
  { question: 'Qual palavra completa: "I have a ___ at 10 a.m. with the team."?', options: ['meeting', 'kitchen', 'weather', 'cousin'], correctIndex: 0, explanation: 'Meeting é reunião.' },
  { question: 'O que significa "deadline"?', options: ['Prazo final', 'Linha morta', 'Reunião', 'Salário'], correctIndex: 0, explanation: 'Deadline é o prazo para entregar algo.' },
  { question: 'Qual combinação está certa?', options: ['meet a deadline', 'make a deadline', 'do a deadline', 'take a deadline'], correctIndex: 0, explanation: 'Em inglês a gente "meets a deadline".' },
  { question: 'Como se diz "cliente" no trabalho?', options: ['client', 'clerk', 'cliché', 'climate'], correctIndex: 0, explanation: 'Client é o cliente de um serviço.' },
  { question: '"Can you send me the ___ by Friday?"', options: ['report', 'reporter', 'repeat', 'record player'], correctIndex: 0, explanation: 'Report é relatório.' },
];
const escritorio: VocabLesson = {
  theme: 'At the office', pt: 'No escritório',
  hook: 'Primeiro dia no emprego novo e todo mundo fala de reunião, prazo e relatório. Com estas palavras você entende tudo e ainda participa da conversa.',
  palavras: [
    ['meeting', 'reunião', 'We have a meeting every Monday.'], ['deadline', 'prazo final', 'The deadline is next Friday.', 'Deadline não tem nada de "linha morta": é o prazo.'],
    ['report', 'relatório', 'I need to finish the report today.'], ['client', 'cliente', 'Our client is from Chile.'],
    ['schedule', 'agenda, cronograma', 'My schedule is very busy this week.'], ['manager', 'gerente', 'Talk to the manager about it.'],
    ['email', 'e-mail', 'I will send you an email later.'], ['office', 'escritório', 'Our office is downtown.'],
    ['teamwork', 'trabalho em equipe', 'Teamwork makes everything easier.'], ['budget', 'orçamento', 'We need a bigger budget for this project.'],
  ].map(([en, pt, ex, dica]) => ({ en, pt, ex, img: null, ...(dica ? { dica } : {}) })),
  combinacoes: [{ en: 'meet a deadline', pt: 'cumprir um prazo' }, { en: 'set up a meeting', pt: 'marcar uma reunião' }, { en: 'send a report', pt: 'enviar um relatório' }],
  falsosAmigos: [{ en: 'pretend', pareceMas: 'pretender', significa: 'fingir' }],
  finalQuiz: quiz,
};
const doPiloto = (id: string): VocabLesson | null => {
  const t = (PILOTO as any).temas.find((x: any) => vocabId('A1', x.nome) === id);
  if (!t) return null;
  return { theme: t.nome, pt: t.pt, hook: 'Família é o assunto número um quando a gente conhece alguém. Com estas palavras você apresenta a sua e pergunta da do outro.', palavras: t.palavras, combinacoes: [], falsosAmigos: [{ en: 'parents', pareceMas: 'parentes', significa: 'pai e mãe' }], finalQuiz: quiz };
};

export const fredVocabApi = {
  get: async (id: string) => {
    await new Promise(r => setTimeout(r, 150));
    if (qp.get('vocab') === 'gerando') return { status: 'generating' as const, id };
    if (qp.get('vocab') === 'erro') return { status: 'failed' as const, id, error: 'O Fred tentou algumas vezes e não conseguiu preparar esta aula. Avise o professor, por favor.' };
    return { status: 'ready' as const, id, lesson: doPiloto(id) || escritorio, progress: qp.get('feita') ? { completedAt: Date.now() } : null };
  },
  complete: async (_id: string, answers: number[]) => {
    const score = answers.filter((a, i) => a === quiz[i].correctIndex).length;
    const pct = Math.round(score / 5 * 100);
    return { score, total: 5, pct, passed: pct >= 60, xpGained: pct >= 60 ? 40 : 0, totalXp: 2380, alreadyCompleted: false, progress: {} };
  },
  regenerate: async () => ({ status: 'generating' }),
  // Painel › Vocabulário: ?vocabadm=meio (parte pronta e com problemas), =fim ou =credito (créditos do Gemini acabaram)
  adminStatus: async () => resumoAdm(),
  adminWarm: async (_max: number, ligar = true) => { ativoMock = ligar; if (ligar) prontasMock = Math.min(461, prontasMock + 4); return resumoAdm(); },
};
let ativoMock = false;
let prontasMock = qp.get('vocabadm') === 'fim' ? 461 : qp.get('vocabadm') === 'meio' ? 187 : qp.get('vocabadm') === 'credito' ? 282 : 0;
const resumoAdm = () => {
  const p = prontasMock;
  const niveis: [string, number][] = [['A1', 60], ['A2', 67], ['B1', 102], ['B2', 120], ['C1', 112]];
  let resto = p;
  const porNivel: Record<string, { total: number; prontas: number }> = {};
  for (const [n, t] of niveis) { const x = Math.min(t, resto); porNivel[n] = { total: t, prontas: x }; resto -= x; }
  const meio = qp.get('vocabadm') === 'meio';
  const problemas = meio ? [
    { id: 'V_A2_x', level: 'A2', theme: 'Business travel basics', estado: 'falhou' as const, tentativas: 3, erro: 'Conteúdo inválido (gemini-3.5-flash, tentativa 2)' },
    { id: 'V_B1_y', level: 'B1', theme: 'Interruptions & turn-taking', estado: 'erro' as const, tentativas: 1, erro: 'deadline exceeded' },
  ] : [];
  if (qp.get('vocabadm') === 'credito' && !ativoMock) {
    const msg = 'Créditos do Gemini esgotados (erro 402 do Google). Recarregue no AI Studio.';
    return {
      contagem: { total: 461, pronta: p, gerando: 0, parada: 0, erro: 0, falhou: 461 - p, falta: 0 },
      porNivel, ordemNiveis: niveis.map(n => n[0]),
      problemas: [{ id: 'V_B2_p', level: 'B2', theme: 'Productivity', estado: 'falhou' as const, tentativas: 3, erro: msg }],
      uso: { entrada: 1.8e6, saida: 1.4e6, aulasComUso: p }, semCredito: 461 - p, motivo: 'sem-credito',
      disparadas: [], ativo: false,
    };
  }
  const gerando = p >= 461 ? 0 : 5;
  return {
    contagem: { total: 461, pronta: p, gerando, parada: 0, erro: meio ? 1 : 0, falhou: meio ? 1 : 0, falta: Math.max(0, 461 - p - gerando - (meio ? 2 : 0)) },
    porNivel, ordemNiveis: niveis.map(n => n[0]), problemas,
    uso: { entrada: p * 9200, saida: p * 5100, aulasComUso: p },
    disparadas: [], ativo: ativoMock,
  };
};
