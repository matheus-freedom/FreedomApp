// ============================================================
// FREEDOMAPP — duelConfig
// ------------------------------------------------------------
// Constantes do Duelo da Roleta usadas pela TELA. As regras de
// verdade moram no servidor (netlify/functions/lib/duel-core.js);
// aqui ficam só a ordem da roleta, cores, nomes e números que a tela
// precisa mostrar. O teste test-duel.mjs confere que os dois lados
// batem — se alguém mudar um e esquecer o outro, o teste acusa.
// ============================================================

import type { IconeFreedom } from './v2/FreedomIcon';

export type DuelCategory = 'grammar' | 'vocabulary' | 'reading' | 'listening' | 'travel' | 'everyday';
export type WheelSlot = DuelCategory | 'crown';

// Mesma ordem do servidor: o índice sorteado lá é a fatia daqui.
export const WHEEL: WheelSlot[] = ['grammar', 'vocabulary', 'reading', 'listening', 'travel', 'everyday', 'crown'];
export const CATEGORIES: DuelCategory[] = ['grammar', 'vocabulary', 'reading', 'listening', 'travel', 'everyday'];

export const STAKES = [0, 1, 2, 5];
export const MAX_TURNS = 15;
export const CROWNS_TO_WIN = 6;
export const METER_MAX = 3;

export const LEAGUES = [
  { id: 'bronze', name: 'Bronze', min: 0, color: '#cd7f32' },
  { id: 'prata', name: 'Prata', min: 150, color: '#cbd5e1' },
  { id: 'ouro', name: 'Ouro', min: 400, color: '#facc15' },
  { id: 'diamante', name: 'Diamante', min: 800, color: '#67e8f9' },
  { id: 'lenda', name: 'Lenda', min: 1500, color: '#f7931e' },
];

// Cada categoria tem cor própria (como os personagens do
// Perguntados): o aluno reconhece a categoria pela cor antes de ler.
// Cores da v2 (prancha Duelo-Roleta aprovada em 28/12): cada categoria
// tem a cor de fundo (`color`) e a cor do texto que vai em cima dela
// (`tinta`), escolhida para ter contraste. `curto` é o nome escrito na
// fatia da roleta. `icone` é o ícone voxel da Freedom (public/icones);
// o `emoji` fica só como reserva para telas antigas.
export const CAT_META: Record<WheelSlot, { label: string; short: string; curto: string; color: string; tinta: string; emoji: string; icone: IconeFreedom }> = {
  grammar: { label: 'Gramática', short: 'Grammar', curto: 'Gramática', color: '#3D5A80', tinta: '#F5EFE8', emoji: '🧩', icone: 'gramatica' },
  vocabulary: { label: 'Vocabulário', short: 'Vocab', curto: 'Vocab.', color: '#3DB39B', tinta: '#12322B', emoji: '📚', icone: 'flashcards' },
  reading: { label: 'Leitura', short: 'Reading', curto: 'Leitura', color: '#8E6CB8', tinta: '#F5EFE8', emoji: '📖', icone: 'livro' },
  listening: { label: 'Listening', short: 'Listening', curto: 'Listening', color: '#E5566B', tinta: '#F5EFE8', emoji: '🎧', icone: 'fone' },
  travel: { label: 'Viagem', short: 'Travel', curto: 'Viagem', color: '#F2C14E', tinta: '#3A2A06', emoji: '✈️', icone: 'aviao' },
  everyday: { label: 'Dia a dia', short: 'Everyday', curto: 'Dia a dia', color: '#B4573C', tinta: '#F5EFE8', emoji: '💬', icone: 'balao' },
  crown: { label: 'Coroa', short: 'Coroa', curto: 'Coroa', color: '#F7931E', tinta: '#1B1714', emoji: '👑', icone: 'coroa' },
};

export const LEVEL_OPTIONS = [
  { level: 'A1', title: 'Iniciante', desc: 'Sei pouquíssimo ou estou começando agora.' },
  { level: 'A2', title: 'Básico', desc: 'Me apresento, falo da rotina e entendo frases simples.' },
  { level: 'B1', title: 'Intermediário', desc: 'Me viro em viagens e conversas do dia a dia.' },
  { level: 'B2', title: 'Intermediário avançado', desc: 'Converso com fluidez sobre vários assuntos.' },
  { level: 'C1', title: 'Avançado', desc: 'Uso o inglês com naturalidade, até no trabalho.' },
] as const;
