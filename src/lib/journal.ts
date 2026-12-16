// Journal alimentaire : entrées, totaux, copies, dates. Calculs purs (testés dans journal.test.ts).

import {
  formatNumber,
  NUTRIENT_KEYS,
  scaleNutrients,
  sumValues,
  type NutrientKey,
  type Nutrients,
  type QtyValue,
  type SumValue,
} from './nutrients';
import { newId, type FoodState, type Portion, type Product, type Unit } from './product';

export const MEALS = ['petit-dej', 'dejeuner', 'diner', 'collation'] as const;
export type Meal = (typeof MEALS)[number];

export const MEAL_LABELS: Record<Meal, string> = {
  'petit-dej': 'Petit-déjeuner',
  dejeuner: 'Déjeuner',
  diner: 'Dîner',
  collation: 'Collations',
};

export interface Entry {
  id: string;
  /** Jour au format AAAA-MM-JJ (heure locale). */
  date: string;
  meal: Meal;
  createdAt: number;
  updatedAt: number;
  name: string;
  brand?: string;
  /** Fiche d'origine (pour les récents et le lien vers la fiche). */
  productId?: string;
  origin?: Product['origin'];
  state?: FoodState;
  unit: Unit;
  /** Quantité saisie : en g/ml, ou en nombre de portions si `portion` est renseigné. */
  amount: number;
  portion?: Pick<Portion, 'id' | 'label' | 'qty'>;
  /**
   * Valeurs pour 100 g/ml copiées au moment de l'ajout.
   * Modifier la fiche produit ensuite ne change donc pas les journées déjà enregistrées.
   */
  per100?: Nutrients;
  /** Saisie rapide (repas dehors) : valeurs totales du plat, sans quantité. */
  totals?: Nutrients;
  /** Valeurs estimées (saisie rapide). */
  estimated?: boolean;
}

/** Quantité en g/ml d'une entrée (null pour une saisie rapide). */
export function entryQty(e: Pick<Entry, 'amount' | 'portion' | 'per100'>): number | null {
  if (!e.per100) return null;
  return e.portion ? e.amount * e.portion.qty : e.amount;
}

/** Valeurs d'une entrée pour la quantité mangée. */
export function entryValues(e: Entry): Record<NutrientKey, QtyValue> {
  // Une saisie rapide contient déjà les totaux : « pour 100 % » du plat.
  if (e.totals) return scaleNutrients(e.totals, 100);
  return scaleNutrients(e.per100!, entryQty(e) ?? 0);
}

export type Totals = Record<NutrientKey, SumValue>;

/** Totaux d'un repas ou d'une journée. Les valeurs inconnues sont comptées à part, jamais comme 0. */
export function totalsOf(entries: Entry[]): Totals {
  const values = entries.map(entryValues);
  const out = {} as Totals;
  for (const k of NUTRIENT_KEYS) out[k] = sumValues(values.map((v) => v[k]));
  return out;
}

/** Part des calories qui vient d'estimations (saisies rapides). */
export function estimatedKcal(entries: Entry[]): number {
  return entries.filter((e) => e.estimated).reduce((s, e) => s + (entryValues(e).energyKcal.v ?? 0), 0);
}

export function entryFromProduct(
  product: Product,
  amount: number,
  portion: Portion | undefined,
  date: string,
  meal: Meal,
  now = Date.now(),
): Entry {
  return {
    id: newId(),
    date,
    meal,
    createdAt: now,
    updatedAt: now,
    name: product.name,
    brand: product.brand,
    productId: product.id,
    origin: product.origin,
    state: product.state,
    unit: product.unit,
    amount,
    portion: portion ? { id: portion.id, label: portion.label, qty: portion.qty } : undefined,
    per100: structuredClone(product.nutrients),
  };
}

/** Copie des entrées vers un autre jour (et éventuellement un autre repas). Les valeurs copiées restent figées. */
export function copyEntries(entries: Entry[], date: string, meal?: Meal, now = Date.now()): Entry[] {
  return entries.map((e, i) => ({
    ...structuredClone(e),
    id: newId(),
    date,
    meal: meal ?? e.meal,
    // Garde l'ordre d'origine.
    createdAt: now + i,
    updatedAt: now + i,
  }));
}

/** Texte de quantité : « 150 g », « 1 pot · 125 g », « 2 × tranche · 50 g ». */
export function formatAmount(e: Pick<Entry, 'amount' | 'portion' | 'unit'>): string {
  const n = (x: number) => formatNumber(x, x >= 100 ? 0 : 1);
  if (!e.portion) return `${n(e.amount)} ${e.unit}`;
  const total = e.amount * e.portion.qty;
  return `${e.amount === 1 ? '' : `${n(e.amount)} × `}${e.portion.label} · ${n(total)} ${e.unit}`;
}

// ---------- Dates (toujours en heure locale) ----------

export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function fromISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

export const todayISO = (now = new Date()) => toISODate(now);

export function isISODate(s: string | null | undefined): s is string {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return toISODate(fromISODate(s)) === s;
}

export function addDays(iso: string, n: number): string {
  const d = fromISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** « Aujourd'hui », « Hier », « Demain » ou « lundi 14 décembre ». */
export function dayLabel(iso: string, today = todayISO()): string {
  if (iso === today) return 'Aujourd’hui';
  if (iso === addDays(today, -1)) return 'Hier';
  if (iso === addDays(today, 1)) return 'Demain';
  const d = fromISODate(iso);
  const opts: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' };
  if (d.getFullYear() !== fromISODate(today).getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString('fr-FR', opts);
}

/** Repas proposé selon l'heure. */
export function defaultMeal(now = new Date()): Meal {
  const h = now.getHours() + now.getMinutes() / 60;
  if (h < 10.5) return 'petit-dej';
  if (h < 15) return 'dejeuner';
  if (h < 18.5) return 'collation';
  return 'diner';
}

export function isMeal(s: string | null | undefined): s is Meal {
  return !!s && (MEALS as readonly string[]).includes(s);
}

/** Jour et repas visés par un ajout, transmis d'écran en écran dans l'adresse (?d=…&m=…). */
export interface AddContext {
  date: string;
  meal: Meal;
}

export function readContext(params: URLSearchParams, now = new Date()): AddContext {
  const d = params.get('d');
  const m = params.get('m');
  return { date: isISODate(d) ? d : todayISO(now), meal: isMeal(m) ? m : defaultMeal(now) };
}

export const contextQuery = (c: AddContext) => `d=${c.date}&m=${c.meal}`;
