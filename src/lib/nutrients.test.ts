import { describe, expect, it } from 'vitest';
import {
  checkCoherence,
  completeEnergy,
  computedKcal,
  emptyNutrients,
  formatNV,
  formatQty,
  inputToNV,
  kcalToKj,
  kjToKcal,
  type Nutrients,
  parseValue,
  scaleNutrients,
  scaleValue,
  sumValues,
} from './nutrients';

function make(values: Partial<Record<keyof Nutrients, number | null>>): Nutrients {
  const n = emptyNutrients('label');
  for (const [k, v] of Object.entries(values)) n[k as keyof Nutrients] = { v: v ?? null, src: 'label' };
  return n;
}

describe('kcal / kJ', () => {
  it('1 kcal = 4,184 kJ', () => {
    expect(kcalToKj(100)).toBeCloseTo(418.4, 6);
    expect(kjToKcal(418.4)).toBeCloseTo(100, 6);
    expect(kjToKcal(kcalToKj(539))).toBeCloseTo(539, 9);
  });

  it('complète kcal depuis kJ et marque la valeur « convertie »', () => {
    const n = completeEnergy(make({ energyKj: 2255 }));
    expect(n.energyKcal.v).toBeCloseTo(538.96, 2);
    expect(n.energyKcal.src).toBe('calc');
    expect(n.energyKj.src).toBe('label');
  });

  it("n'invente rien si les deux énergies manquent", () => {
    const n = completeEnergy(make({ proteins: 10 }));
    expect(n.energyKcal.v).toBeNull();
    expect(n.energyKj.v).toBeNull();
  });

  it('ne remplace pas une valeur existante', () => {
    const n = completeEnergy(make({ energyKcal: 100, energyKj: 420 }));
    expect(n.energyKcal).toEqual({ v: 100, src: 'label' });
    expect(n.energyKj).toEqual({ v: 420, src: 'label' });
  });
});

describe('lecture des saisies', () => {
  it('virgule ou point', () => {
    expect(parseValue('12,5')).toEqual({ kind: 'number', value: 12.5 });
    expect(parseValue(' 12.5 ')).toEqual({ kind: 'number', value: 12.5 });
    expect(parseValue('0')).toEqual({ kind: 'number', value: 0 });
  });
  it('vide ou tiret = inconnue (pas 0)', () => {
    expect(parseValue('')).toEqual({ kind: 'empty' });
    expect(parseValue('-')).toEqual({ kind: 'empty' });
    expect(inputToNV('', 'label')).toEqual({ v: null, src: 'label' });
  });
  it('traces et « < x » (format Ciqual)', () => {
    expect(parseValue('traces')).toEqual({ kind: 'traces' });
    expect(parseValue('< 0,5')).toEqual({ kind: 'lt', max: 0.5 });
    expect(parseValue('<0.05')).toEqual({ kind: 'lt', max: 0.05 });
    expect(inputToNV('traces', 'ciqual')).toEqual({ v: 0, src: 'ciqual', q: 'traces' });
    expect(inputToNV('< 0,5', 'ciqual')).toEqual({ v: 0, src: 'ciqual', q: 'lt', max: 0.5 });
  });
  it('refuse le texte invalide et les négatifs', () => {
    expect(parseValue('abc')).toEqual({ kind: 'invalid' });
    expect(parseValue('-3')).toEqual({ kind: 'invalid' });
    expect(parseValue('1,2,3')).toEqual({ kind: 'invalid' });
    expect(inputToNV('abc', 'label')).toBeNull();
  });
});

describe('quantités et portions', () => {
  const skyr = make({ energyKcal: 63, proteins: 11, carbohydrates: 4, fat: 0.2, fiber: null });

  it('règle de trois sur 100 g', () => {
    const v = scaleNutrients(skyr, 150);
    expect(v.energyKcal.v).toBeCloseTo(94.5, 6);
    expect(v.proteins.v).toBeCloseTo(16.5, 6);
    expect(v.fat.v).toBeCloseTo(0.3, 6);
  });

  it('une portion = nombre × poids de la portion', () => {
    const yaourt = 125;
    const v = scaleNutrients(skyr, 2 * yaourt);
    expect(v.energyKcal.v).toBeCloseTo(157.5, 6);
  });

  it('une valeur inconnue reste inconnue après calcul', () => {
    expect(scaleNutrients(skyr, 150).fiber).toEqual({ v: null, min: false });
    expect(formatQty('fiber', scaleNutrients(skyr, 150).fiber)).toBe('inconnue');
  });

  it('0 g donne 0', () => {
    expect(scaleNutrients(skyr, 0).energyKcal.v).toBe(0);
  });

  it('« < x » compte 0 et garde la borne', () => {
    const q = scaleValue({ v: 0, src: 'ciqual', q: 'lt', max: 0.5 }, 200);
    expect(q).toEqual({ v: 0, min: true, max: 1 });
    expect(formatQty('fat', q)).toBe('< 1 g');
  });

  it('traces compte 0 et s’affiche « traces »', () => {
    const q = scaleValue({ v: 0, src: 'ciqual', q: 'traces' }, 200);
    expect(q.v).toBe(0);
    expect(formatQty('sugars', q)).toBe('traces');
  });
});

describe('totaux', () => {
  it('additionne les connues et compte les inconnues à part', () => {
    const s = sumValues([
      { v: 10, min: false },
      { v: null, min: false },
      { v: 5.5, min: false },
    ]);
    expect(s).toEqual({ v: 15.5, unknown: 1, min: false });
  });
  it('signale un total minimum si un « < x » est inclus', () => {
    expect(sumValues([{ v: 3, min: false }, { v: 0, min: true, max: 1 }]).min).toBe(true);
  });
  it('liste vide = 0', () => {
    expect(sumValues([])).toEqual({ v: 0, unknown: 0, min: false });
  });
});

describe('cohérence des fiches', () => {
  it('formule 4P + 4G + 9L + 2 fibres + 7 alcool', () => {
    expect(computedKcal(make({ proteins: 10, carbohydrates: 20, fat: 5, fiber: 3, alcohol: 0 }))).toBe(
      40 + 80 + 45 + 6,
    );
    expect(computedKcal(make({ proteins: 0, carbohydrates: 0, fat: 0, alcohol: 10 }))).toBe(70);
  });

  it('fiche correcte (Nutella) : ok', () => {
    const r = checkCoherence(
      make({ energyKcal: 539, energyKj: 2252, proteins: 6.3, carbohydrates: 57.5, sugars: 56.3, fat: 30.9, saturatedFat: 10.6 }),
    );
    expect(r.status).toBe('ok');
  });

  it('tient compte des fibres et de l’alcool', () => {
    // 100 g de flocons d'avoine : 367 kcal ; sans les fibres l'écart serait plus grand
    const avoine = make({ energyKcal: 367, proteins: 13.5, carbohydrates: 58.7, fat: 7, fiber: 10 });
    expect(checkCoherence(avoine).status).toBe('ok');
    // vin rouge : 85 kcal, quasi tout vient de l'alcool
    const vin = make({ energyKcal: 85, proteins: 0.1, carbohydrates: 2.6, fat: 0, alcohol: 10.4 });
    expect(checkCoherence(vin).status).toBe('ok');
  });

  it('signale des calories très différentes des macros', () => {
    const r = checkCoherence(make({ energyKcal: 250, proteins: 20, carbohydrates: 50, fat: 10 }));
    expect(r.status).toBe('warning');
    expect(r.computed).toBe(370);
  });

  it('tolère les arrondis sur les aliments peu caloriques', () => {
    expect(checkCoherence(make({ energyKcal: 20, proteins: 1, carbohydrates: 3, fat: 0.5 })).status).toBe('ok');
  });

  it('signale des kJ saisis comme kcal', () => {
    const r = checkCoherence(make({ energyKcal: 2255, energyKj: 2255, proteins: 6.3, carbohydrates: 57.5, fat: 30.9 }));
    expect(r.status).toBe('warning');
    expect(r.messages.some((m) => m.includes('kJ'))).toBe(true);
  });

  it('ne compare pas kcal et kJ si l’une est convertie', () => {
    const n = completeEnergy(make({ energyKj: 400, proteins: 4, carbohydrates: 16, fat: 1.2 }));
    expect(checkCoherence(n).status).toBe('ok');
  });

  it('« inconnu » si une macro principale manque', () => {
    expect(checkCoherence(make({ energyKcal: 100, proteins: 5, carbohydrates: null, fat: 2 })).status).toBe('unknown');
  });

  it('signale plus de 100 g de nutriments pour 100 g', () => {
    expect(checkCoherence(make({ proteins: 60, carbohydrates: 50, fat: 1 })).status).toBe('warning');
  });
});

describe('affichage', () => {
  it('inconnue, traces, < x', () => {
    expect(formatNV('proteins', { v: null, src: 'off' })).toBe('inconnue');
    expect(formatNV('sugars', { v: 0, src: 'ciqual', q: 'traces' })).toBe('traces');
    expect(formatNV('fat', { v: 0, src: 'ciqual', q: 'lt', max: 0.5 })).toBe('< 0,5 g');
    expect(formatNV('energyKcal', { v: 538.96, src: 'calc' })).toBe('539 kcal');
    expect(formatNV('proteins', { v: 6.34, src: 'off' })).toBe('6,3 g');
  });
});
