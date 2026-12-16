// Objectifs journaliers et « reste à manger ». Calculs purs (testés dans goals.test.ts).

export interface Goals {
  kcalMin: number;
  kcalMax: number;
  /** Poids de référence (kg) pour les objectifs en g/kg. */
  weightKg: number;
  proteinPerKg: number;
  fatPerKg: number;
  /** Glucides fixes en g ; absent = le reste des calories. */
  carbsG?: number;
}

export type Range = [number, number];

export interface Targets {
  kcal: Range;
  proteins: number;
  fat: number;
  carbs: Range;
}

export function computeTargets(g: Goals): Targets {
  const proteins = Math.round(g.weightKg * g.proteinPerKg);
  const fat = Math.round(g.weightKg * g.fatPerKg);
  const rest = (kcal: number) => Math.max(0, Math.round((kcal - 4 * proteins - 9 * fat) / 4));
  return {
    kcal: [g.kcalMin, g.kcalMax],
    proteins,
    fat,
    carbs: g.carbsG !== undefined ? [g.carbsG, g.carbsG] : [rest(g.kcalMin), rest(g.kcalMax)],
  };
}

/** Problèmes bloquants dans les objectifs saisis. */
export function validateGoals(g: Partial<Goals>): string[] {
  const errors: string[] = [];
  const pos = (x: number | undefined) => x !== undefined && Number.isFinite(x) && x > 0;
  if (!pos(g.kcalMin) || !pos(g.kcalMax)) errors.push('Indique une fourchette de calories.');
  else if (g.kcalMin! > g.kcalMax!) errors.push('Le minimum de calories dépasse le maximum.');
  if (!pos(g.weightKg)) errors.push('Indique ton poids de référence.');
  if (!pos(g.proteinPerKg)) errors.push('Indique les protéines en g par kg.');
  if (!pos(g.fatPerKg)) errors.push('Indique les lipides en g par kg.');
  if (g.carbsG !== undefined && !(Number.isFinite(g.carbsG) && g.carbsG >= 0)) errors.push('Glucides : quantité non valide.');
  return errors;
}

/** Remarques non bloquantes (objectifs incompatibles entre eux). */
export function goalsWarnings(g: Goals): string[] {
  const t = computeTargets(g);
  const fixed = 4 * t.proteins + 9 * t.fat;
  const out: string[] = [];
  if (g.carbsG === undefined && fixed >= g.kcalMax)
    out.push(`Protéines et lipides font déjà ${fixed} kcal : il ne reste rien pour les glucides.`);
  if (g.carbsG !== undefined) {
    const total = fixed + 4 * g.carbsG;
    if (total < g.kcalMin || total > g.kcalMax)
      out.push(`Tes macros font ${total} kcal, hors de ta fourchette ${g.kcalMin}–${g.kcalMax} kcal.`);
  }
  return out;
}

export type RangeStatus =
  | { kind: 'below'; min: number; max: number }
  | { kind: 'within' }
  | { kind: 'above'; over: number };

/** Où en est-on par rapport à une fourchette : reste min–max, dedans, ou au-dessus. */
export function rangeStatus(consumed: number, [min, max]: Range): RangeStatus {
  if (consumed < min) return { kind: 'below', min: min - consumed, max: max - consumed };
  if (consumed <= max) return { kind: 'within' };
  return { kind: 'above', over: consumed - max };
}
