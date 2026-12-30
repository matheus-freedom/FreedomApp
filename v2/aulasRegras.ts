// ════════════════════════════════════════════════════════════════
// Aulas da turma: textos de data e hora e a ponte entre o step da
// aula e a Jornada. Só cálculo, sem React e sem rede (test-aulas.mjs).
// ════════════════════════════════════════════════════════════════
import type { StepDaAula } from '../services/minhasAulas';
import { buildSeasonNodes, JourneyId, JourneyKind, JourneyNode, JourneyNodeProgress, SEASONS } from '../journeys';

// ── Datas e horas ───────────────────────────────────────────────
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const diaLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const meioDia = (iso: string) => new Date(`${iso}T12:00:00`);

/** "9:00" → "9h"; "19:30" → "19h30". Vazio se não der para ler. */
export const horaBR = (hora: string | undefined | null): string => {
  const m = String(hora || '').match(/(\d{1,2})\s*[:h]?\s*(\d{2})?/);
  if (!m) return '';
  const h = Number(m[1]), min = m[2] && m[2] !== '00' ? m[2] : '';
  return h >= 0 && h < 24 ? `${h}h${min}` : '';
};

/** "ter, 05/01" */
export const dataCurta = (iso: string): string => {
  const d = meioDia(iso);
  return `${SEMANA[d.getDay()]}, ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/** "Dezembro de 2026" */
export const mesPorExtenso = (iso: string): string => {
  const [a, m] = iso.split('-').map(Number);
  const nome = MESES[(m || 1) - 1] || '';
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} de ${a}`;
};

export const diaDaSemana = (iso: string): string => SEMANA[meioDia(iso).getDay()];
export const diaDoMes = (iso: string): number => meioDia(iso).getDate();

/**
 * Quando é a próxima aula, para o aviso do step:
 *   "aula de hoje, às 9h" · "aula de amanhã, às 19h30" · "aula de ter, 05/01, às 9h"
 * Sem data (turma sem agenda, recesso longo): "próxima aula".
 */
export const quandoEhAAula = (proxima: { data: string; hora: string } | null, agora: Date = new Date()): string => {
  if (!proxima?.data) return 'próxima aula';
  const hoje = diaLocal(agora);
  const amanha = diaLocal(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1));
  const dia = proxima.data === hoje ? 'hoje' : proxima.data === amanha ? 'amanhã' : dataCurta(proxima.data);
  const h = horaBR(proxima.hora);
  return `aula de ${dia}${h ? `, às ${h}` : ''}`;
};

// ── Step da aula dentro da Jornada ──────────────────────────────
/**
 * O node da Jornada que corresponde ao step da aula. `step` é o
 * stepNumber (1..N) e não a posição: os Reviews ocupam posições na
 * trilha, então o Step 4 fica na posição 4, depois do Review 1.
 */
export const nodeDaAula = (jornada: JourneyId, s: StepDaAula | null | undefined): JourneyNode | null => {
  if (!s || !Number.isInteger(s.season) || s.season < 0) return null;
  try {
    return buildSeasonNodes(jornada, s.season).find(n => n.type === 'step' && n.stepNumber === s.step) || null;
  } catch { return null; }
};

/**
 * Qual exercício abrir no step: o primeiro ainda não feito. Com todos
 * feitos, o de pior nota (refazer esse é o que mais ajuda). `completo`
 * diz se os 5 já foram feitos, que é o "Pronto para a aula".
 */
export const exercicioDoStep = (node: JourneyNode, prog: JourneyNodeProgress | undefined): { kind: JourneyKind; feitos: number; completo: boolean } => {
  const ex = prog?.exercises || {};
  const feitos = node.kinds.filter(k => ex[k]).length;
  const pendente = node.kinds.find(k => !ex[k]);
  const kind = pendente || [...node.kinds].sort((a, b) => (ex[a]?.bestPct ?? 0) - (ex[b]?.bestPct ?? 0))[0];
  return { kind, feitos, completo: feitos === node.kinds.length };
};

/**
 * O step anterior ao da aula, para o aluno que já fez o step da aula
 * revisar o que veio antes (decisão do Matheus, 30/12: revisar em vez
 * de adiantar o conteúdo que o professor ainda não deu). No Step 1, é o
 * último step da season anterior; no Step 1 do A1, não há anterior.
 */
export const stepAnterior = (jornada: JourneyId, s: StepDaAula | null | undefined): { season: number; nivel: string; node: JourneyNode } | null => {
  const atual = nodeDaAula(jornada, s);
  if (!s || !atual) return null;
  try {
    if (s.step > 1) {
      const node = buildSeasonNodes(jornada, s.season).find(n => n.type === 'step' && n.stepNumber === s.step - 1);
      return node ? { season: s.season, nivel: SEASONS[s.season].level, node } : null;
    }
    if (s.season === 0) return null;
    const steps = buildSeasonNodes(jornada, s.season - 1).filter(n => n.type === 'step');
    const node = steps[steps.length - 1];
    return node ? { season: s.season - 1, nivel: SEASONS[s.season - 1].level, node } : null;
  } catch { return null; }
};
