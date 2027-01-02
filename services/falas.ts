// ════════════════════════════════════════════════════════════════
// Diálogos do listening, lado do app.
// A IA às vezes devolve a conversa inteira numa linha só
// ("Murilo: Welcome! … Delia: Hi! …"). Aqui separamos uma fala por
// linha para a transcrição, e descobrimos os personagens para o
// rótulo do player. A versão completa (que decide as vozes do áudio)
// fica no servidor: netlify/functions/lib/tts-speakers.js.
// ════════════════════════════════════════════════════════════════
import { Speaker } from '../types';

const ROTULO = String.raw`\p{Lu}[\p{L}'’.-]*(?: \p{Lu}[\p{L}'’.-]*){0,2}`;
const semAcento = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[\s.'-]+/)[0];

/** Uma fala por linha: quebra antes de cada "Nome:" que se repete ou foi declarado. */
export const separarFalas = (texto: string, speakers?: Speaker[] | null): string => {
  let t = String(texto || '').replace(/\r\n?/g, '\n');
  t = t.replace(new RegExp(String.raw`\*{1,2}(${ROTULO})\*{0,2}\s*:\s*\*{0,2}\s*`, 'gu'), '$1: ');
  const declarados = new Set((speakers || []).map(s => semAcento(s?.name || '')).filter(Boolean));
  const contagem = new Map<string, number>();
  for (const m of t.matchAll(new RegExp(String.raw`(^|[.!?…"”')\]]\s+|\n\s*)(${ROTULO}):\s+(?=\S)`, 'gu'))) {
    contagem.set(m[2], (contagem.get(m[2]) || 0) + 1);
  }
  const valem = new Set([...contagem.entries()].filter(([r, n]) => n >= 2 || declarados.has(semAcento(r))).map(([r]) => r));
  if (valem.size < 2) return t.trim();
  return t.replace(new RegExp(String.raw`([.!?…"”')\]])[ \t]+(${ROTULO}):\s+(?=\S)`, 'gu'),
    (tudo, fim, rotulo) => valem.has(rotulo) ? `${fim}\n${rotulo}: ` : tudo).trim();
};

/** Nomes de quem fala, na ordem (só quando é um diálogo de 2 pessoas). */
export const personagensDoDialogo = (texto: string, speakers?: Speaker[] | null): string[] => {
  const linhas = separarFalas(texto, speakers).split('\n');
  const vistos: string[] = [];
  const conta = new Map<string, number>();
  for (const l of linhas) {
    const m = l.trim().match(new RegExp(String.raw`^(${ROTULO}):\s+\S`, 'u'));
    if (!m) continue;
    if (!conta.has(m[1])) vistos.push(m[1]);
    conta.set(m[1], (conta.get(m[1]) || 0) + 1);
  }
  return vistos.length === 2 ? vistos : [];
};
