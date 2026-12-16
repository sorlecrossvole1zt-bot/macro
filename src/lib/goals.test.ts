import { describe, expect, it } from 'vitest';
import { computeTargets, goalsWarnings, rangeStatus, validateGoals, type Goals } from './goals';

const base: Goals = { kcalMin: 2400, kcalMax: 2600, weightKg: 80, proteinPerKg: 2, fatPerKg: 0.9 };

describe('objectifs', () => {
  it('protéines et lipides en g/kg, glucides = le reste', () => {
    const t = computeTargets(base);
    expect(t.proteins).toBe(160);
    expect(t.fat).toBe(72);
    // (2400 − 4×160 − 9×72) / 4 = 278 ; (2600 − 640 − 648) / 4 = 328
    expect(t.carbs).toEqual([278, 328]);
    expect(t.kcal).toEqual([2400, 2600]);
  });

  it('glucides fixes', () => {
    expect(computeTargets({ ...base, carbsG: 300 }).carbs).toEqual([300, 300]);
  });

  it('jamais de glucides négatifs', () => {
    const t = computeTargets({ ...base, kcalMin: 1000, kcalMax: 1200 });
    expect(t.carbs).toEqual([0, 0]);
    expect(goalsWarnings({ ...base, kcalMin: 1000, kcalMax: 1200 })[0]).toContain('il ne reste rien');
  });

  it('macros fixes hors de la fourchette', () => {
    // 640 + 648 + 4×100 = 1688 kcal
    expect(goalsWarnings({ ...base, carbsG: 100 })[0]).toContain('1688 kcal');
    expect(goalsWarnings({ ...base, carbsG: 300 })).toEqual([]);
  });

  it('saisie incomplète ou incohérente', () => {
    expect(validateGoals(base)).toEqual([]);
    expect(validateGoals({ ...base, kcalMin: 2700 })).toContain('Le minimum de calories dépasse le maximum.');
    expect(validateGoals({ ...base, weightKg: undefined })).toContain('Indique ton poids de référence.');
    expect(validateGoals({ ...base, carbsG: NaN })).toContain('Glucides : quantité non valide.');
    expect(validateGoals({})).toHaveLength(4);
  });
});

describe('reste à manger', () => {
  it('sous, dans et au-dessus de la fourchette', () => {
    expect(rangeStatus(1850, [2400, 2600])).toEqual({ kind: 'below', min: 550, max: 750 });
    expect(rangeStatus(2400, [2400, 2600])).toEqual({ kind: 'within' });
    expect(rangeStatus(2600, [2400, 2600])).toEqual({ kind: 'within' });
    expect(rangeStatus(2720, [2400, 2600])).toEqual({ kind: 'above', over: 120 });
  });
});
