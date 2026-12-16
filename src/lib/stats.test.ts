import { describe, expect, it } from 'vitest';
import { computeTargets } from './goals';
import { entryFromProduct, type Entry } from './journal';
import { completeEnergy, emptyNutrients } from './nutrients';
import type { Product } from './product';
import {
  dayStats,
  macroSplit,
  parseWeight,
  periodOf,
  rollingAverage,
  shiftPeriod,
  summarize,
  topFoods,
  weightChange,
  weightTrend,
} from './stats';

function product(id: string, kcal: number | null, p: number, c: number, f: number): Product {
  const n = emptyNutrients('off');
  n.energyKcal = { v: kcal, src: 'off' };
  n.proteins = { v: p, src: 'off' };
  n.carbohydrates = { v: c, src: 'off' };
  n.fat = { v: f, src: 'off' };
  return { id, origin: 'off', barcodes: [], name: id, unit: 'g', nutrients: completeEnergy(n), portions: [], createdAt: 0, updatedAt: 0 };
}

const riz = product('riz', 150, 3, 33, 0.5);
const poulet = product('poulet', 120, 25, 0, 2);
const mystere = product('mystere', null, 10, 0, 0);
const at = (p: Product, g: number, date: string): Entry => entryFromProduct(p, g, undefined, date, 'dejeuner');

describe('périodes', () => {
  it('semaine du lundi au dimanche', () => {
    const w = periodOf('semaine', '2026-12-16'); // mercredi
    expect(w.start).toBe('2026-12-14');
    expect(w.end).toBe('2026-12-20');
    expect(w.days).toHaveLength(7);
    expect(w.label).toBe('Du 14 au 20 décembre');
    expect(periodOf('semaine', '2026-12-14').start).toBe('2026-12-14'); // lundi
    expect(periodOf('semaine', '2026-12-20').start).toBe('2026-12-14'); // dimanche
  });

  it('semaine à cheval sur deux mois et deux années', () => {
    const w = periodOf('semaine', '2027-01-01');
    expect(w.start).toBe('2026-12-28');
    expect(w.end).toBe('2027-01-03');
    expect(w.label).toBe('Du 28 décembre au 3 janvier');
  });

  it('mois calendaire, y compris février bissextile', () => {
    const m = periodOf('mois', '2026-12-16');
    expect(m.start).toBe('2026-12-01');
    expect(m.end).toBe('2026-12-31');
    expect(m.days).toHaveLength(31);
    expect(m.label).toBe('Décembre 2026');
    expect(periodOf('mois', '2028-02-10').days).toHaveLength(29);
    expect(periodOf('mois', '2027-02-10').days).toHaveLength(28);
  });

  it('période précédente et suivante', () => {
    expect(shiftPeriod(periodOf('semaine', '2026-12-16'), -1).start).toBe('2026-12-07');
    expect(shiftPeriod(periodOf('mois', '2026-12-16'), 1).label).toBe('Janvier 2027');
    expect(shiftPeriod(periodOf('mois', '2026-03-31'), -1).start).toBe('2026-02-01');
  });
});

describe('bilan d’une période', () => {
  const days = periodOf('semaine', '2026-12-16').days; // 14 → 20
  const entries = [
    at(riz, 400, '2026-12-14'), // 600 kcal
    at(poulet, 1000, '2026-12-14'), // 1200 kcal → 1800
    at(riz, 1600, '2026-12-15'), // 2400 kcal
    at(riz, 200, '2026-12-16'), // aujourd'hui : non compté
    at(riz, 100, '2026-12-13'), // hors période
  ];

  it('statut de chaque jour', () => {
    const s = dayStats(days, entries, new Set(), '2026-12-16');
    expect(s.map((d) => d.status)).toEqual(['counted', 'counted', 'today', 'future', 'future', 'future', 'future']);
    expect(s[0].totals.energyKcal.v).toBeCloseTo(1800);
  });

  it('journées incomplètes et vides exclues des moyennes', () => {
    const s = dayStats(days, entries, new Set(['2026-12-15']), '2026-12-18');
    expect(s.map((d) => d.status).slice(0, 4)).toEqual(['counted', 'incomplete', 'counted', 'empty']);
    const sum = summarize(s);
    expect(sum.counted).toBe(2); // 14 (1800) et 16 (300)
    expect(sum.incomplete).toBe(1);
    expect(sum.empty).toBe(1);
    expect(sum.kcal.v).toBeCloseTo((1800 + 300) / 2);
    expect(sum.kcal.min).toBe(false);
    expect(sum.inRange).toBeNull();
  });

  it('jours dans la fourchette, moyenne minimale si valeur inconnue', () => {
    const targets = computeTargets({ kcalMin: 1700, kcalMax: 2500, weightKg: 70, proteinPerKg: 2, fatPerKg: 1 });
    const s = dayStats(days, [...entries, at(mystere, 100, '2026-12-15')], new Set(), '2026-12-17');
    const sum = summarize(s, targets);
    expect(sum.counted).toBe(3);
    expect(sum.inRange).toBe(2); // 1800 et 2400 ; 300 non
    expect(sum.kcal.min).toBe(true); // un aliment sans calories le 15
    expect(sum.proteins.min).toBe(false);
  });

  it('aucune journée comptée', () => {
    const sum = summarize(dayStats(days, [], new Set(), '2026-12-16'));
    expect(sum.counted).toBe(0);
    expect(sum.kcal).toEqual({ v: 0, min: false });
  });

  it('moyenne glissante sur les n jours avant aujourd’hui', () => {
    const all = periodOf('mois', '2026-12-16').days;
    const s = dayStats(all, entries, new Set(), '2026-12-16');
    const r = rollingAverage(s, '2026-12-16', 7);
    expect(r.counted).toBe(3); // 13, 14, 15
    expect(r.kcal.v).toBeCloseTo((150 + 1800 + 2400) / 3);
  });
});

describe('répartition et aliments', () => {
  it('part des calories par macro', () => {
    const s = macroSplit(150, 300, 70)!; // 600 + 1200 + 630 = 2430
    expect(s.p).toBeCloseTo(600 / 2430);
    expect(s.c).toBeCloseTo(1200 / 2430);
    expect(s.f).toBeCloseTo(630 / 2430);
    expect(s.p + s.c + s.f).toBeCloseTo(1);
    expect(macroSplit(0, 0, 0)).toBeNull();
  });

  it('aliments qui pèsent le plus', () => {
    const days = periodOf('semaine', '2026-12-16').days;
    const s = dayStats(
      days,
      [at(riz, 400, '2026-12-14'), at(riz, 200, '2026-12-15'), at(poulet, 100, '2026-12-15'), at(mystere, 100, '2026-12-15')],
      new Set(),
      '2026-12-20',
    );
    const top = topFoods(s);
    expect(top.map((t) => t.key)).toEqual(['riz', 'poulet']); // sans calories connues : absent
    expect(top[0].kcal).toBeCloseTo(900);
    expect(top[0].count).toBe(2);
    expect(top[0].share).toBeCloseTo(900 / 1020);
  });
});

describe('poids', () => {
  const weights = [
    { date: '2026-12-01', kg: 75, at: 0 },
    { date: '2026-12-03', kg: 74.6, at: 0 },
    { date: '2026-12-07', kg: 74.8, at: 0 },
    { date: '2026-12-08', kg: 74.2, at: 0 },
  ];

  it('moyenne sur 7 jours, jours sans pesée ignorés', () => {
    const t = weightTrend([...weights].reverse());
    expect(t.map((p) => p.date)).toEqual(['2026-12-01', '2026-12-03', '2026-12-07', '2026-12-08']);
    expect(t[0].avg7).toBe(75);
    expect(t[2].avg7).toBeCloseTo((75 + 74.6 + 74.8) / 3); // 1er → 7 inclus
    expect(t[3].avg7).toBeCloseTo((74.6 + 74.8 + 74.2) / 3); // le 1er sort de la fenêtre
  });

  it('évolution de la moyenne', () => {
    const t = weightTrend(weights);
    expect(weightChange(t, 7)).toBeCloseTo(t[3].avg7 - 75);
    expect(weightChange(t, 30)).toBeNull();
    expect(weightChange([], 7)).toBeNull();
  });

  it('saisie du poids', () => {
    expect(parseWeight('74,6')).toBe(74.6);
    expect(parseWeight(' 102.25 ')).toBe(102.25);
    expect(parseWeight('7,46')).toBeNull();
    expect(parseWeight('746')).toBeNull();
    expect(parseWeight('abc')).toBeNull();
  });
});
