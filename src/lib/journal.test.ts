import { describe, expect, it } from 'vitest';
import {
  addDays,
  copyEntries,
  dayLabel,
  defaultMeal,
  entryFromProduct,
  entryQty,
  entryValues,
  estimatedKcal,
  formatAmount,
  isISODate,
  readContext,
  toISODate,
  totalsOf,
  type Entry,
} from './journal';
import { completeEnergy, emptyNutrients, type Nutrients } from './nutrients';
import type { Product } from './product';
import { quickMacroKcal, quickTotals } from './quick';

function nutrients(values: Partial<Record<keyof Nutrients, number | null>>, src: 'off' | 'ciqual' = 'off'): Nutrients {
  const n = emptyNutrients(src);
  for (const [k, v] of Object.entries(values)) n[k as keyof Nutrients] = { v: v ?? null, src };
  return completeEnergy(n);
}

const skyr: Product = {
  id: 'off:1',
  origin: 'off',
  barcodes: ['1'],
  name: 'Skyr',
  brand: 'Milbona',
  unit: 'g',
  nutrients: nutrients({ energyKcal: 57, proteins: 8.9, carbohydrates: 4.6, fat: 0.2 }),
  portions: [{ id: 'pot', label: '1 pot', qty: 150, src: 'off' }],
  createdAt: 0,
  updatedAt: 0,
};

const riz: Product = {
  id: 'ciqual:9100',
  origin: 'ciqual',
  barcodes: [],
  name: 'Riz blanc, cuit',
  unit: 'g',
  state: 'cuit',
  nutrients: nutrients({ energyKcal: 130, proteins: 2.7, carbohydrates: 28.2, fat: 0.3 }, 'ciqual'),
  portions: [],
  createdAt: 0,
  updatedAt: 0,
};

describe('entrées du journal', () => {
  it('quantité en g et en portions', () => {
    const g = entryFromProduct(skyr, 200, undefined, '2026-12-16', 'collation');
    expect(entryQty(g)).toBe(200);
    expect(entryValues(g).energyKcal.v).toBeCloseTo(114);
    const pots = entryFromProduct(skyr, 2, skyr.portions[0], '2026-12-16', 'collation');
    expect(entryQty(pots)).toBe(300);
    expect(entryValues(pots).proteins.v).toBeCloseTo(26.7);
    expect(entryValues(pots).energyKj.v).toBeCloseTo(57 * 3 * 4.184);
  });

  it('les valeurs sont copiées : modifier la fiche ne change pas le journal', () => {
    const product = structuredClone(skyr);
    const e = entryFromProduct(product, 100, undefined, '2026-12-16', 'collation');
    product.nutrients.energyKcal = { v: 999, src: 'user' };
    product.name = 'Autre nom';
    expect(entryValues(e).energyKcal.v).toBe(57);
    expect(e.name).toBe('Skyr');
    expect(e.state).toBeUndefined();
    expect(entryFromProduct(riz, 100, undefined, '2026-12-16', 'diner').state).toBe('cuit');
  });

  it('textes de quantité', () => {
    expect(formatAmount({ amount: 150, unit: 'g' })).toBe('150 g');
    expect(formatAmount({ amount: 12.5, unit: 'ml' })).toBe('12,5 ml');
    expect(formatAmount({ amount: 1, unit: 'g', portion: { id: 'p', label: '1 pot', qty: 150 } })).toBe('1 pot · 150 g');
    expect(formatAmount({ amount: 1.5, unit: 'g', portion: { id: 'p', label: 'tranche', qty: 25 } })).toBe(
      '1,5 × tranche · 37,5 g',
    );
  });
});

describe('totaux', () => {
  const day = [
    entryFromProduct(skyr, 1, skyr.portions[0], '2026-12-16', 'petit-dej'), // 85,5 kcal
    entryFromProduct(riz, 250, undefined, '2026-12-16', 'dejeuner'), // 325 kcal
  ];

  it('additionne les repas', () => {
    const t = totalsOf(day);
    expect(t.energyKcal.v).toBeCloseTo(85.5 + 325);
    expect(t.proteins.v).toBeCloseTo(13.35 + 6.75);
    expect(t.energyKcal.unknown).toBe(0);
    expect(t.energyKcal.min).toBe(false);
    expect(totalsOf([]).energyKcal).toEqual({ v: 0, unknown: 0, min: false });
  });

  it('une valeur inconnue est comptée à part, pas comme 0', () => {
    const mystery: Product = { ...skyr, id: 'u:1', nutrients: nutrients({ proteins: 10 }) };
    const t = totalsOf([...day, entryFromProduct(mystery, 100, undefined, '2026-12-16', 'diner')]);
    expect(t.energyKcal.unknown).toBe(1);
    expect(t.energyKcal.v).toBeCloseTo(410.5);
    expect(t.proteins.unknown).toBe(0);
    expect(t.proteins.v).toBeCloseTo(13.35 + 6.75 + 10);
  });

  it('« < x » rend le total minimal, « traces » compte 0', () => {
    const n = nutrients({ energyKcal: 20, proteins: 1, carbohydrates: 3 }, 'ciqual');
    n.fat = { v: 0, src: 'ciqual', q: 'lt', max: 0.5 };
    n.sugars = { v: 0, src: 'ciqual', q: 'traces' };
    const veg: Product = { ...riz, id: 'ciqual:1', nutrients: n };
    const t = totalsOf([entryFromProduct(veg, 200, undefined, '2026-12-16', 'diner')]);
    expect(t.fat.v).toBe(0);
    expect(t.fat.min).toBe(true);
    expect(t.sugars.v).toBe(0);
    expect(t.sugars.min).toBe(false);
    expect(entryValues(entryFromProduct(veg, 200, undefined, '2026-12-16', 'diner')).fat.max).toBe(1);
  });
});

describe('saisie rapide (repas dehors)', () => {
  it('totaux estimés, champs vides inconnus', () => {
    const totals = quickTotals({ energy: 850, energyUnit: 'kcal', proteins: 35, carbohydrates: null, fat: 40 });
    expect(totals.energyKcal).toEqual({ v: 850, src: 'estimate' });
    expect(totals.energyKj.src).toBe('calc');
    expect(totals.energyKj.v).toBeCloseTo(3556.4);
    expect(totals.carbohydrates.v).toBeNull();
    expect(totals.fiber.v).toBeNull();
    const e: Entry = {
      id: 'q',
      date: '2026-12-16',
      meal: 'diner',
      createdAt: 0,
      updatedAt: 0,
      name: 'Burger frites',
      unit: 'g',
      amount: 1,
      totals,
      estimated: true,
    };
    expect(entryQty(e)).toBeNull();
    expect(entryValues(e).energyKcal.v).toBe(850);
    expect(entryValues(e).proteins.v).toBe(35);
    expect(entryValues(e).carbohydrates.v).toBeNull();
    const t = totalsOf([e, entryFromProduct(riz, 100, undefined, '2026-12-16', 'diner')]);
    expect(t.energyKcal.v).toBe(980);
    expect(t.carbohydrates.unknown).toBe(1);
    expect(estimatedKcal([e])).toBe(850);
  });

  it('énergie saisie en kJ', () => {
    const totals = quickTotals({ energy: 4184, energyUnit: 'kJ', proteins: null, carbohydrates: null, fat: null });
    expect(totals.energyKj).toEqual({ v: 4184, src: 'estimate' });
    expect(totals.energyKcal.v).toBeCloseTo(1000);
    expect(totals.energyKcal.src).toBe('calc');
  });

  it('kcal d’après les macros seulement si les trois sont connues', () => {
    expect(quickMacroKcal(30, 100, 20)).toBe(700);
    expect(quickMacroKcal(30, null, 20)).toBeNull();
  });
});

describe('copier un repas ou une journée', () => {
  const src = [
    entryFromProduct(skyr, 1, skyr.portions[0], '2026-12-15', 'petit-dej', 1000),
    entryFromProduct(riz, 200, undefined, '2026-12-15', 'dejeuner', 2000),
  ];

  it('nouvelles entrées, même valeurs, nouveau jour', () => {
    const copies = copyEntries(src, '2026-12-16', undefined, 5000);
    expect(copies).toHaveLength(2);
    expect(copies.map((c) => c.date)).toEqual(['2026-12-16', '2026-12-16']);
    expect(copies.map((c) => c.meal)).toEqual(['petit-dej', 'dejeuner']);
    expect(copies[0].id).not.toBe(src[0].id);
    expect(new Set(copies.map((c) => c.id)).size).toBe(2);
    expect(copies[0].createdAt).toBeLessThan(copies[1].createdAt);
    expect(totalsOf(copies).energyKcal.v).toBeCloseTo(totalsOf(src).energyKcal.v);
    // L'original n'est pas touché, et la copie est indépendante.
    expect(src[0].date).toBe('2026-12-15');
    copies[0].per100!.energyKcal.v = 1;
    expect(src[0].per100!.energyKcal.v).toBe(57);
  });

  it('vers un autre repas', () => {
    const copies = copyEntries([src[0]], '2026-12-16', 'collation');
    expect(copies[0].meal).toBe('collation');
  });
});

describe('dates', () => {
  it('jour local au format AAAA-MM-JJ', () => {
    expect(toISODate(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30'); // passage à l'heure d'été
    expect(addDays('2026-10-24', 2)).toBe('2026-10-26'); // passage à l'heure d'hiver
    expect(isISODate('2026-02-30')).toBe(false);
    expect(isISODate('2026-12-16')).toBe(true);
    expect(isISODate('demain')).toBe(false);
  });

  it('libellés', () => {
    expect(dayLabel('2026-12-16', '2026-12-16')).toBe('Aujourd’hui');
    expect(dayLabel('2026-12-15', '2026-12-16')).toBe('Hier');
    expect(dayLabel('2026-12-17', '2026-12-16')).toBe('Demain');
    expect(dayLabel('2026-12-14', '2026-12-16')).toBe('lundi 14 décembre');
  });

  it('repas selon l’heure et contexte d’ajout', () => {
    expect(defaultMeal(new Date(2026, 0, 1, 7))).toBe('petit-dej');
    expect(defaultMeal(new Date(2026, 0, 1, 12, 30))).toBe('dejeuner');
    expect(defaultMeal(new Date(2026, 0, 1, 16))).toBe('collation');
    expect(defaultMeal(new Date(2026, 0, 1, 20))).toBe('diner');
    const now = new Date(2026, 11, 16, 20);
    expect(readContext(new URLSearchParams('d=2026-12-15&m=dejeuner'), now)).toEqual({ date: '2026-12-15', meal: 'dejeuner' });
    expect(readContext(new URLSearchParams('d=nimporte&m=brunch'), now)).toEqual({ date: '2026-12-16', meal: 'diner' });
  });
});
