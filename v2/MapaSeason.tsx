import React from 'react';
import type { JourneyId } from '../journeys';

// ════════════════════════════════════════════════════════════════
// MAPA DA SEASON ATRÁS DA TRILHA
// ────────────────────────────────────────────────────────────────
// Cada jornada tem os próprios 5 mapas voxel (um por season), gerados
// no Gemini. Jornada sem mapa próprio numa season usa o da Freedom.
// Dia/noite e estações do ano ficaram para depois (pedido do Matheus
// em 29/12); o código dessas camadas está guardado fora do app.
// ════════════════════════════════════════════════════════════════

const MAPAS: Record<JourneyId, (string | null)[]> = {
  freedom: [1, 2, 3, 4, 5].map(n => `/v2/mapas/season-${n}.webp`),
  business: [1, 2, 3, 4, 5].map(n => `/v2/mapas/business-${n}.webp`),
  young: [1, 2, 3, 4, 5].map(n => `/v2/mapas/young-${n}.webp`),
  traveler: ['/v2/mapas/traveler-1.webp', '/v2/mapas/traveler-2.webp', null, null, null],
};

export const mapaDa = (jornada: JourneyId, season: number): string | null =>
  MAPAS[jornada]?.[season] || MAPAS.freedom[season] || null;

/** O mapa preso atrás da trilha, com o véu que deixa os steps legíveis. */
export const MapaFundo: React.FC<{ src: string; season: number }> = ({ src }) => (
  <div className="v2-mapa-trilha__fundo" aria-hidden="true" style={{ ['--mapa' as any]: `url(${src})` }} />
);
