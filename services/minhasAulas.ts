// ══════════════════════════════════════════════════════════════
// Aulas do aluno logado, vindas da Freedom Gestão e do LPG:
// frequência, histórico das aulas e o step para a próxima aula.
// Quem monta tudo é o servidor (minhas-aulas.js); aqui é só o pedido.
// ══════════════════════════════════════════════════════════════
import { auth } from './firebase';
import { Level } from '../types';

const URL = import.meta.env.DEV
  ? 'http://localhost:8888/.netlify/functions/minhas-aulas'
  : '/.netlify/functions/minhas-aulas';

export interface AulaDoAluno {
  id: string; data: string; status: 'presente' | 'falta' | 'justificada';
  reposicao?: boolean; sessao?: 2; nivel?: string; professor?: string;
  tema?: string; titulo?: string; codigo?: string; homework?: string; recado?: string;
}

// Step da Jornada. `season` é o índice de SEASONS (0 = A1) e `step` é o
// stepNumber do JourneyNode (1..N, sem contar os Reviews).
export interface StepDaAula { nivel: Level; season: number; step: number; tema: string }

export interface AvisoDeStep {
  id: string;                 // muda a cada aula dada: é um aviso novo
  estudar: StepDaAula;        // o que a turma está vendo agora
  emSeguida: StepDaAula | null;
  aulaDe: string;             // data da aula que gerou o aviso
  proximaAula: { data: string; hora: string } | null; // já pula feriado e recesso
  visto: boolean;
}

export type MinhasAulas = { ligado: false } | {
  ligado: true; aulas: AulaDoAluno[]; atualizadoEm: number;
  turma: { nome: string; nivel: string | null; professor: string | null } | null;
  frequencia: { presencas: number; faltas: number; justificadas: number; total: number; percentual: number | null };
  aviso: AvisoDeStep | null;
};

const pedir = async (corpo: Record<string, unknown>) => {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Sua sessão expirou. Faça login novamente.');
  const res = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(corpo) })
    .catch(() => { throw new Error('Sem conexão com o servidor. Confira sua internet e tente de novo.'); });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || 'Não consegui carregar suas aulas agora.');
  return data;
};

export const minhasAulas = (): Promise<MinhasAulas> => pedir({});
// Chame quando o aluno abrir ou dispensar o aviso.
export const marcarAvisoVisto = (id: string): Promise<void> => pedir({ visto: id }).then(() => {});
