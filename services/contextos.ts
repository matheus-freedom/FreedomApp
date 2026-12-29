// ════════════════════════════════════════════════════════════════
// Contextos variados para os exercícios do Praticar (lado do app).
// Lê o mesmo banco das functions (netlify/functions/lib/contextos.json):
// centenas de situações por público e área da vida. Aqui o sorteio
// leva em conta a idade do aluno (criança, adolescente, adulto) e
// evita as últimas 25 situações que ele já viu neste aparelho.
// ════════════════════════════════════════════════════════════════
import BANCO from '../netlify/functions/lib/contextos.json';
import { Theme } from '../types';

type Publico = 'criancas' | 'adolescentes' | 'adultos';
const IDADE: Record<Publico, string> = { criancas: 'children aged 7 to 12', adolescentes: 'teenagers aged 13 to 17', adultos: 'adults' };
const RECENTES = 25;

let aluno: { userId: string; publico: Publico } | null = null;

// Chamado pelo App quando o perfil carrega. `idade` é a data de
// nascimento do cadastro (AAAA-MM-DD); sem ela, vale "adultos".
export const definirAlunoContexto = (userId: string | null, nascimento?: string | null) => {
  if (!userId) { aluno = null; return; }
  let publico: Publico = 'adultos';
  const d = nascimento ? new Date(nascimento) : null;
  if (d && !isNaN(d.getTime())) {
    const hoje = new Date();
    let anos = hoje.getFullYear() - d.getFullYear();
    if (hoje.getMonth() < d.getMonth() || (hoje.getMonth() === d.getMonth() && hoje.getDate() < d.getDate())) anos--;
    if (anos >= 4 && anos <= 12) publico = 'criancas';
    else if (anos >= 13 && anos <= 17) publico = 'adolescentes';
  }
  aluno = { userId, publico };
};

const lerRecentes = (): string[] => {
  if (!aluno) return [];
  try { return JSON.parse(localStorage.getItem(`ctx_recentes_${aluno.userId}`) || '[]'); } catch { return []; }
};
const guardarRecente = (cenario: string) => {
  if (!aluno) return;
  try {
    const lista = [cenario, ...lerRecentes().filter(c => c !== cenario)].slice(0, RECENTES);
    localStorage.setItem(`ctx_recentes_${aluno.userId}`, JSON.stringify(lista));
  } catch { /* navegador sem armazenamento */ }
};

const sortear = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

/** Bloco de instrução (em inglês) com a situação sorteada para este exercício. */
export const blocoContextoPratica = (theme?: Theme): string => {
  const publico: Publico = theme === Theme.Business ? 'adultos' : (aluno?.publico || 'adultos');
  const areas = (BANCO.publicos as any)[publico] as Record<string, string[] | string>;
  const chaves = theme === Theme.Business ? ['trabalho'] : Object.keys(areas).filter(k => Array.isArray(areas[k]));
  const todas = chaves.flatMap(k => areas[k] as string[]);
  const recentes = new Set(lerRecentes());
  const candidatas = todas.filter(c => !recentes.has(c));
  const cenario = sortear(candidatas.length ? candidatas : todas);
  guardarRecente(cenario);
  const comTexto = theme === Theme.Reading || theme === Theme.Listening || theme === Theme.Business;
  const lugar = Math.random() < 0.35 ? sortear(BANCO.lugares) : null;
  return [
    `- Situation for this activity: ${cenario}${lugar ? `, in ${lugar}` : ''}. The topic chosen by the student always comes first: if it does not fit this situation, invent a NEW everyday situation for the same audience, never one of the overused contexts below.`,
    `- Audience: ${IDADE[publico]}. Keep characters, places and problems believable for this audience.`,
    comTexto ? `- Text format: ${sortear(BANCO.formatos)}.` : null,
    `- AVOID these overused contexts: ${BANCO.evitar.join(', ')}.`,
  ].filter(Boolean).join('\n');
};
