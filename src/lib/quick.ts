// Saisie rapide (repas dehors) : totaux estimés du plat. Testé dans journal.test.ts.

import { completeEnergy, emptyNutrients, type Nutrients } from './nutrients';

export interface QuickValues {
  energy: number | null;
  energyUnit: 'kcal' | 'kJ';
  proteins: number | null;
  carbohydrates: number | null;
  fat: number | null;
}

/** Totaux d'une saisie rapide. Un champ vide reste inconnu ; kcal ↔ kJ est converti (source « Converti »). */
export function quickTotals(q: QuickValues): Nutrients {
  const n = emptyNutrients('estimate');
  if (q.energy !== null) {
    if (q.energyUnit === 'kJ') n.energyKj = { v: q.energy, src: 'estimate' };
    else n.energyKcal = { v: q.energy, src: 'estimate' };
  }
  n.proteins = { v: q.proteins, src: 'estimate' };
  n.carbohydrates = { v: q.carbohydrates, src: 'estimate' };
  n.fat = { v: q.fat, src: 'estimate' };
  return completeEnergy(n);
}

/** kcal d'après les macros (4 / 4 / 9), seulement si les trois sont connues. */
export function quickMacroKcal(p: number | null, c: number | null, f: number | null): number | null {
  if (p === null || c === null || f === null) return null;
  return 4 * p + 4 * c + 9 * f;
}
