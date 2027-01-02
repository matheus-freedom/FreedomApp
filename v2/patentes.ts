import { UserTier } from '../types';
import type { IconeFreedom } from './FreedomIcon';

// ════════════════════════════════════════════════════════════════
// PATENTES FREEDOM (pelo XP total do aluno)
// ────────────────────────────────────────────────────────────────
// Antes a tabela ficava dentro do App.tsx. Agora o App (que detecta
// a subida depois de cada exercício) e a tela "Nova patente" leem a
// mesma lista, então os limites nunca ficam diferentes entre as duas.
// ════════════════════════════════════════════════════════════════

export interface Patente { tier: UserTier; curto: string; min: number; max: number; icone: IconeFreedom }

export const PATENTES: Patente[] = [
  { tier: UserTier.Starter, curto: 'Starter', min: 0, max: 5000, icone: 'estrela' },
  { tier: UserTier.Warrior, curto: 'Warrior', min: 5001, max: 15000, icone: 'medalha-bronze' },
  { tier: UserTier.Genius, curto: 'Genius', min: 15001, max: 35000, icone: 'medalha-prata' },
  { tier: UserTier.Pro, curto: 'Pro', min: 35001, max: 60000, icone: 'medalha-ouro' },
  { tier: UserTier.Legend, curto: 'Legend', min: 60001, max: Infinity, icone: 'coroa' },
];

export const patenteDoXp = (xp: number): Patente =>
  PATENTES.find(p => xp >= p.min && xp <= p.max) || PATENTES[0];
