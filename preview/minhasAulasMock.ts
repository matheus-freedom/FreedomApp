// Prévia local: simula a function minhas-aulas (sem servidor).
//   ?aulas=1        conta ligada (sem o parâmetro: não ligada, como a maioria hoje)
//   ?aulas=erro     falha de rede      ?aulas=vazio  ligada, sem aulas
//   &visto=1        aviso já visto     &passo=N  step da aula (padrão 3)   &nivel=A1
//   &semdata=1      proximaAula null   &semseguida=1  emSeguida null
import CURRICULO from '../netlify/functions/lib/journey-curriculum.json';
export type { AulaDoAluno, StepDaAula, AvisoDeStep, MinhasAulas } from '../services/minhasAulas';
import type { MinhasAulas } from '../services/minhasAulas';

const qp = new URLSearchParams(location.search);
const NIVEIS = ['A1', 'A2', 'B1', 'B2', 'C1'];
const G = (CURRICULO as any).grammar as Record<string, string[]>;
const passo = (nivel: string, step: number) => ({ nivel: nivel as any, season: NIVEIS.indexOf(nivel), step, tema: G[nivel][step - 1] });
const daqui = (dias: number) => { const d = new Date(); d.setDate(d.getDate() + dias); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export const minhasAulas = async (): Promise<MinhasAulas> => {
  await new Promise(r => setTimeout(r, 120));
  const modo = qp.get('aulas');
  if (!modo) return { ligado: false };
  if (modo === 'erro') throw new Error('Sem conexão com o servidor. Confira sua internet e tente de novo.');
  const nivel = qp.get('nivel') || 'A1';
  const step = Number(qp.get('passo') || 3);
  const vazio = modo === 'vazio';
  return {
    ligado: true, atualizadoEm: Date.now(),
    turma: { nome: 'Turma Quarta 19h', nivel, professor: 'Matheus Oliveira' },
    frequencia: vazio ? { presencas: 0, faltas: 0, justificadas: 0, total: 0, percentual: null } : (qp.get('freq') === 'baixa' ? { presencas: 4, faltas: 8, justificadas: 1, total: 13, percentual: 31 } : { presencas: 11, faltas: 1, justificadas: 1, total: 13, percentual: 85 }),
    aviso: vazio ? null : {
      id: 'aula-123', estudar: passo(nivel, step),
      emSeguida: qp.get('semseguida') ? null : passo(nivel, step + 1),
      aulaDe: '2026-12-23',
      proximaAula: qp.get('semdata') ? null : { data: '2027-01-05', hora: '9:00' },
      visto: !!qp.get('visto'),
    },
    aulas: vazio ? [] : [
      { id: 'a1', data: '2026-12-23', status: 'presente', nivel, professor: 'Matheus', tema: G[nivel][step - 1], titulo: 'What did you do last weekend?', codigo: 'K7P2QX', homework: 'Write 5 sentences about your last weekend using the Simple Past. Bring them to class.', recado: 'Great job today, Ana! Your pronunciation of the -ed endings is much better. Keep practicing the irregular verbs.' },
      { id: 'a2', data: '2026-12-16', status: 'falta', nivel, professor: 'Matheus', tema: G[nivel][step - 2], titulo: 'Talking about the past', codigo: 'M3RT8A', homework: 'Sem homework' },
      { id: 'a3', data: '2026-12-11', status: 'presente', nivel, professor: 'Matheus', tema: G[nivel][step - 2], reposicao: true, homework: 'Workbook page 32, exercises 1 to 4.' },
      { id: 'a4', data: '2026-12-09', status: 'justificada', nivel, professor: 'Matheus', tema: G[nivel][Math.max(0, step - 3)], codigo: 'B8LQ2Z' },
      { id: 'a5', data: '2026-12-02', status: 'presente', nivel, professor: 'Matheus', titulo: 'Conversation club: holidays' },
      { id: 'a6', data: '2026-11-25', status: 'presente', nivel, professor: 'Matheus', tema: G[nivel][0], titulo: 'Introducing yourself', codigo: 'Q1WE9R', recado: 'Welcome to the group!' },
      { id: 'a7', data: '2026-11-25', status: 'presente', nivel, professor: 'Matheus', sessao: 2 },
      { id: 'a8', data: '2026-11-18', status: 'presente', nivel, professor: 'Matheus', tema: G[nivel][0], codigo: 'Z5XC4V' },
    ],
  } as MinhasAulas;
};

export const marcarAvisoVisto = async (id: string): Promise<void> => { console.log('[prévia] aviso visto', id); };
