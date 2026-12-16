// Récap de la semaine / du mois et suivi du poids. Calculs purs (testés dans stats.test.ts).

import type { Range, Targets } from './goals';
import { addDays, entryValues, estimatedKcal, fromISODate, toISODate, totalsOf, type Entry, type Totals } from './journal';

// ---------- Périodes ----------

export type PeriodKind = 'semaine' | 'mois';

export interface Period {
  kind: PeriodKind;
  start: string;
  end: string;
  days: string[];
  label: string;
}

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

function range(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Semaine du lundi au dimanche, ou mois calendaire, contenant `anchor`. */
export function periodOf(kind: PeriodKind, anchor: string): Period {
  const a = fromISODate(anchor);
  if (kind === 'semaine') {
    const start = addDays(anchor, -((a.getDay() + 6) % 7));
    const end = addDays(start, 6);
    const s = fromISODate(start);
    const e = fromISODate(end);
    const label =
      s.getMonth() === e.getMonth()
        ? `Du ${s.getDate()} au ${e.getDate()} ${MONTHS[e.getMonth()]}`
        : `Du ${s.getDate()} ${MONTHS[s.getMonth()]} au ${e.getDate()} ${MONTHS[e.getMonth()]}`;
    return { kind, start, end, days: range(start, end), label };
  }
  const start = toISODate(new Date(a.getFullYear(), a.getMonth(), 1, 12));
  const end = toISODate(new Date(a.getFullYear(), a.getMonth() + 1, 0, 12));
  const label = `${MONTHS[a.getMonth()].charAt(0).toUpperCase()}${MONTHS[a.getMonth()].slice(1)} ${a.getFullYear()}`;
  return { kind, start, end, days: range(start, end), label };
}

/** Période précédente (n = -1) ou suivante (n = 1). */
export function shiftPeriod(p: Period, n: number): Period {
  if (p.kind === 'semaine') return periodOf('semaine', addDays(p.start, 7 * n));
  const s = fromISODate(p.start);
  return periodOf('mois', toISODate(new Date(s.getFullYear(), s.getMonth() + n, 1, 12)));
}

// ---------- Journées ----------

export type DayStatus = 'counted' | 'empty' | 'incomplete' | 'today' | 'future';

export interface DayStat {
  date: string;
  status: DayStatus;
  entries: Entry[];
  totals: Totals;
  estimatedKcal: number;
}

/**
 * Bilan de chaque jour. Seules les journées « counted » entrent dans les moyennes :
 * passées, avec au moins un aliment, et non marquées incomplètes. Aujourd'hui n'est pas compté (journée en cours).
 */
export function dayStats(days: string[], entries: Entry[], incomplete: Set<string>, today: string): DayStat[] {
  const byDay = new Map<string, Entry[]>();
  for (const e of entries) {
    const l = byDay.get(e.date);
    if (l) l.push(e);
    else byDay.set(e.date, [e]);
  }
  return days.map((date) => {
    const list = byDay.get(date) ?? [];
    let status: DayStatus;
    if (date > today) status = 'future';
    else if (date === today) status = 'today';
    else if (list.length === 0) status = 'empty';
    else if (incomplete.has(date)) status = 'incomplete';
    else status = 'counted';
    return { date, status, entries: list, totals: totalsOf(list), estimatedKcal: estimatedKcal(list) };
  });
}

/** Moyenne par jour. `min` : au moins une journée contient une valeur inconnue ou « < x » (moyenne minimale). */
export interface Average {
  v: number;
  min: boolean;
}

export interface PeriodSummary {
  counted: number;
  incomplete: number;
  empty: number;
  kcal: Average;
  proteins: Average;
  carbohydrates: Average;
  fat: Average;
  /** Jours comptés dont les calories sont dans la fourchette (null sans objectifs). */
  inRange: number | null;
  /** Part des calories venant de repas estimés (0 à 1). */
  estimatedShare: number;
}

function average(stats: DayStat[], key: 'energyKcal' | 'proteins' | 'carbohydrates' | 'fat'): Average {
  if (stats.length === 0) return { v: 0, min: false };
  const sum = stats.reduce((s, d) => s + d.totals[key].v, 0);
  return { v: sum / stats.length, min: stats.some((d) => d.totals[key].unknown > 0 || d.totals[key].min) };
}

export function summarize(stats: DayStat[], targets?: Targets | null): PeriodSummary {
  const counted = stats.filter((d) => d.status === 'counted');
  const kcalTotal = counted.reduce((s, d) => s + d.totals.energyKcal.v, 0);
  const estimated = counted.reduce((s, d) => s + d.estimatedKcal, 0);
  return {
    counted: counted.length,
    incomplete: stats.filter((d) => d.status === 'incomplete').length,
    empty: stats.filter((d) => d.status === 'empty').length,
    kcal: average(counted, 'energyKcal'),
    proteins: average(counted, 'proteins'),
    carbohydrates: average(counted, 'carbohydrates'),
    fat: average(counted, 'fat'),
    inRange: targets ? counted.filter((d) => inRange(d.totals.energyKcal.v, targets.kcal)).length : null,
    estimatedShare: kcalTotal > 0 ? estimated / kcalTotal : 0,
  };
}

const inRange = (v: number, [min, max]: Range) => v >= min && v <= max;

/** Part des calories apportée par chaque macro (4 / 4 / 9 kcal par g). */
export function macroSplit(p: number, c: number, f: number): { p: number; c: number; f: number } | null {
  const total = 4 * p + 4 * c + 9 * f;
  if (total <= 0) return null;
  return { p: (4 * p) / total, c: (4 * c) / total, f: (9 * f) / total };
}

export interface TopFood {
  key: string;
  name: string;
  kcal: number;
  count: number;
  /** Part des calories de la période (0 à 1). */
  share: number;
}

/** Aliments qui apportent le plus de calories sur les journées données. */
export function topFoods(stats: DayStat[], n = 5): TopFood[] {
  const map = new Map<string, TopFood>();
  let total = 0;
  for (const d of stats) {
    for (const e of d.entries) {
      const kcal = entryValues(e).energyKcal.v ?? 0;
      total += kcal;
      const key = e.productId ?? `nom:${e.name.toLowerCase()}`;
      const t = map.get(key) ?? { key, name: e.name, kcal: 0, count: 0, share: 0 };
      t.kcal += kcal;
      t.count += 1;
      map.set(key, t);
    }
  }
  return [...map.values()]
    .filter((t) => t.kcal > 0)
    .sort((a, b) => b.kcal - a.kcal)
    .slice(0, n)
    .map((t) => ({ ...t, share: total > 0 ? t.kcal / total : 0 }));
}

/** Moyenne des calories sur les `n` jours avant aujourd'hui (journées comptées seulement). */
export function rollingAverage(stats: DayStat[], today: string, n: number): { kcal: Average; proteins: Average; counted: number } {
  const from = addDays(today, -n);
  const counted = stats.filter((d) => d.status === 'counted' && d.date >= from && d.date < today);
  return { kcal: average(counted, 'energyKcal'), proteins: average(counted, 'proteins'), counted: counted.length };
}

// ---------- Poids ----------

export interface Weight {
  /** AAAA-MM-JJ : une pesée par jour (la dernière remplace la précédente). */
  date: string;
  kg: number;
  at: number;
}

export interface WeightPoint {
  date: string;
  kg: number;
  /** Moyenne des pesées des 7 derniers jours (ce jour compris). */
  avg7: number;
}

export function weightTrend(weights: Weight[]): WeightPoint[] {
  const sorted = [...weights].sort((a, b) => (a.date < b.date ? -1 : 1));
  return sorted.map((w) => {
    const from = addDays(w.date, -6);
    const window = sorted.filter((x) => x.date >= from && x.date <= w.date);
    return { date: w.date, kg: w.kg, avg7: window.reduce((s, x) => s + x.kg, 0) / window.length };
  });
}

/** Évolution de la moyenne 7 jours sur `days` jours (null si pas assez de recul). */
export function weightChange(trend: WeightPoint[], days: number): number | null {
  if (trend.length < 2) return null;
  const last = trend[trend.length - 1];
  const target = addDays(last.date, -days);
  const before = [...trend].reverse().find((p) => p.date <= target);
  return before ? last.avg7 - before.avg7 : null;
}

/** Lit un poids saisi (« 74,6 »). Bornes larges pour refuser les fautes de frappe évidentes. */
export function parseWeight(raw: string): number | null {
  const s = raw.trim().replace(',', '.');
  if (!/^\d{2,3}(\.\d{1,2})?$/.test(s)) return null;
  const kg = Number(s);
  return kg >= 25 && kg <= 350 ? kg : null;
}
