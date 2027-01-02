import { Theme, PlacementSkill } from '../types';
import type { IconeFreedom } from './FreedomIcon';

// Nome e ícone de cada habilidade, iguais aos do Praticar, para todas
// as telas falarem a mesma língua (antes o Nivelamento dizia "Audição"
// e o Praticar dizia "Listening").

export const TEMA_INFO: Record<Theme, { nome: string; icone: IconeFreedom }> = {
  [Theme.Grammar]: { nome: 'Gramática', icone: 'gramatica' },
  [Theme.Vocabulary]: { nome: 'Vocabulário', icone: 'flashcards' },
  [Theme.Reading]: { nome: 'Leitura', icone: 'livro' },
  [Theme.Listening]: { nome: 'Listening', icone: 'fone' },
  [Theme.Writing]: { nome: 'Escrita', icone: 'lapis' },
  [Theme.Business]: { nome: 'Business', icone: 'maleta' },
};

export const temaInfo = (t: string) => TEMA_INFO[t as Theme] || { nome: t, icone: 'estrela' as IconeFreedom };

export const HABILIDADE_NIVEL: Record<PlacementSkill, { nome: string; icone: IconeFreedom }> = {
  [PlacementSkill.Grammar]: TEMA_INFO[Theme.Grammar],
  [PlacementSkill.Reading]: TEMA_INFO[Theme.Reading],
  [PlacementSkill.Writing]: TEMA_INFO[Theme.Writing],
  [PlacementSkill.Listening]: TEMA_INFO[Theme.Listening],
};
