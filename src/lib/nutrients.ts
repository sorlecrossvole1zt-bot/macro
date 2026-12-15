// Modèle nutritionnel et calculs purs (testés dans nutrients.test.ts).
// Règle d'or : une valeur absente vaut `null` (« inconnue »), jamais 0.

export const KJ_PER_KCAL = 4.184;

export const NUTRIENT_KEYS = [
  'energyKcal',
  'energyKj',
  'proteins',
  'carbohydrates',
  'sugars',
  'fat',
  'saturatedFat',
  'fiber',
  'salt',
  'alcohol',
] as const;
export type NutrientKey = (typeof NUTRIENT_KEYS)[number];

export const NUTRIENT_LABELS: Record<NutrientKey, string> = {
  energyKcal: 'Énergie (kcal)',
  energyKj: 'Énergie (kJ)',
  proteins: 'Protéines',
  carbohydrates: 'Glucides',
  sugars: 'dont sucres',
  fat: 'Lipides',
  saturatedFat: 'dont acides gras saturés',
  fiber: 'Fibres',
  salt: 'Sel',
  alcohol: 'Alcool',
};

export const NUTRIENT_UNITS: Record<NutrientKey, string> = {
  energyKcal: 'kcal',
  energyKj: 'kJ',
  proteins: 'g',
  carbohydrates: 'g',
  sugars: 'g',
  fat: 'g',
  saturatedFat: 'g',
  fiber: 'g',
  salt: 'g',
  alcohol: 'g',
};

/** D'où vient une valeur. */
export type Source = 'off' | 'ciqual' | 'label' | 'estimate' | 'user' | 'calc';

export const SOURCE_LABELS: Record<Source, string> = {
  off: 'Open Food Facts',
  ciqual: 'Ciqual (Anses)',
  label: 'Étiquette',
  estimate: 'Estimé',
  user: 'Corrigé par toi',
  calc: 'Converti',
};

/** Une valeur pour 100 g ou 100 ml. */
export interface NV {
  /** null = inconnue. Pour « traces » et « < x », v vaut 0 (compté 0 dans les totaux). */
  v: number | null;
  src: Source;
  /** Qualificatif Ciqual : traces, ou « inférieur à max ». */
  q?: 'traces' | 'lt';
  max?: number;
}

export type Nutrients = Record<NutrientKey, NV>;

export function emptyNutrients(src: Source): Nutrients {
  const n = {} as Nutrients;
  for (const k of NUTRIENT_KEYS) n[k] = { v: null, src };
  return n;
}

// ---------- Saisie ----------

export type ParsedInput =
  | { kind: 'empty' }
  | { kind: 'number'; value: number }
  | { kind: 'traces' }
  | { kind: 'lt'; max: number }
  | { kind: 'invalid' };

/**
 * Lit une valeur tapée par l'utilisateur ou issue de Ciqual :
 * « 12,5 », « 12.5 », « traces », « < 0,5 », « - » (absent), vide.
 */
export function parseValue(raw: string | number | null | undefined): ParsedInput {
  if (raw === null || raw === undefined) return { kind: 'empty' };
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? { kind: 'number', value: raw } : { kind: 'invalid' };
  }
  const s = raw.trim().replace(/ /g, ' ').toLowerCase();
  if (s === '' || s === '-' || s === '–') return { kind: 'empty' };
  if (s === 'traces' || s === 'trace') return { kind: 'traces' };
  const lt = s.match(/^<\s*([0-9]+(?:[.,][0-9]+)?)$/);
  if (lt) return { kind: 'lt', max: Number(lt[1].replace(',', '.')) };
  if (!/^[0-9]+(?:[.,][0-9]+)?$/.test(s)) return { kind: 'invalid' };
  return { kind: 'number', value: Number(s.replace(',', '.')) };
}

/** Convertit une saisie en NV (ou null si invalide). */
export function inputToNV(raw: string, src: Source): NV | null {
  const p = parseValue(raw);
  switch (p.kind) {
    case 'empty':
      return { v: null, src };
    case 'number':
      return { v: p.value, src };
    case 'traces':
      return { v: 0, src, q: 'traces' };
    case 'lt':
      return { v: 0, src, q: 'lt', max: p.max };
    default:
      return null;
  }
}

/** Texte à remettre dans un champ de formulaire pour une NV. */
export function nvToInput(nv: NV): string {
  if (nv.q === 'traces') return 'traces';
  if (nv.q === 'lt') return `< ${formatNumber(nv.max ?? 0, 2)}`;
  if (nv.v === null) return '';
  return formatNumber(nv.v, 2);
}

// ---------- kcal / kJ ----------

export const kcalToKj = (kcal: number) => kcal * KJ_PER_KCAL;
export const kjToKcal = (kj: number) => kj / KJ_PER_KCAL;

/**
 * Complète kcal depuis kJ (ou l'inverse) si une seule des deux est connue.
 * La valeur calculée est marquée src = 'calc'. Rien n'est inventé si les deux manquent.
 */
export function completeEnergy(n: Nutrients): Nutrients {
  const out = { ...n };
  const kcal = n.energyKcal.v;
  const kj = n.energyKj.v;
  if (kcal === null && kj !== null) out.energyKcal = { v: kjToKcal(kj), src: 'calc' };
  if (kj === null && kcal !== null) out.energyKj = { v: kcalToKj(kcal), src: 'calc' };
  return out;
}

// ---------- Quantités ----------

/** Valeur d'un nutriment pour une quantité donnée (en g ou ml). */
export interface QtyValue {
  /** null = inconnue */
  v: number | null;
  /** true si la valeur réelle peut être plus élevée (un « < x » compté 0). */
  min: boolean;
  /** Pour un « < x » seul : borne haute pour cette quantité. */
  max?: number;
  traces?: boolean;
}

export function scaleValue(nv: NV, quantity: number): QtyValue {
  if (nv.v === null) return { v: null, min: false };
  const out: QtyValue = { v: (nv.v * quantity) / 100, min: nv.q === 'lt' };
  if (nv.q === 'lt' && nv.max !== undefined) out.max = (nv.max * quantity) / 100;
  if (nv.q === 'traces') out.traces = true;
  return out;
}

export function scaleNutrients(n: Nutrients, quantity: number): Record<NutrientKey, QtyValue> {
  const out = {} as Record<NutrientKey, QtyValue>;
  for (const k of NUTRIENT_KEYS) out[k] = scaleValue(n[k], quantity);
  return out;
}

/** Somme de plusieurs valeurs : les inconnues sont comptées à part, jamais comme 0. */
export interface SumValue {
  /** Somme des valeurs connues */
  v: number;
  /** Nombre d'éléments dont la valeur est inconnue */
  unknown: number;
  min: boolean;
}

export function sumValues(values: QtyValue[]): SumValue {
  let v = 0;
  let unknown = 0;
  let min = false;
  for (const x of values) {
    if (x.v === null) unknown++;
    else v += x.v;
    if (x.min) min = true;
  }
  return { v, unknown, min };
}

// ---------- Cohérence ----------

export interface CoherenceResult {
  status: 'ok' | 'warning' | 'unknown';
  /** kcal annoncées pour 100 */
  declared: number | null;
  /** kcal recalculées depuis les macros pour 100 */
  computed: number | null;
  /** écart relatif, 0.2 = 20 % */
  gap: number | null;
  messages: string[];
}

/** Coefficients du règlement UE 1169/2011 (kcal par g). */
export const ATWATER = { proteins: 4, carbohydrates: 4, fat: 9, fiber: 2, alcohol: 7 } as const;

export function computedKcal(n: Nutrients): number | null {
  const p = n.proteins.v;
  const c = n.carbohydrates.v;
  const f = n.fat.v;
  if (p === null || c === null || f === null) return null;
  return (
    ATWATER.proteins * p +
    ATWATER.carbohydrates * c +
    ATWATER.fat * f +
    ATWATER.fiber * (n.fiber.v ?? 0) +
    ATWATER.alcohol * (n.alcohol.v ?? 0)
  );
}

/**
 * Signale une fiche probablement fausse :
 * - kcal annoncées très différentes de 4P + 4G + 9L + 2 fibres + 7 alcool
 *   (écart > 15 % ET > 10 kcal pour 100 g, pour tolérer les arrondis d'étiquette) ;
 * - kcal et kJ annoncées qui ne correspondent pas (facteur 4,184, tolérance 6 %) ;
 * - plus de 100 g de nutriments pour 100 g.
 */
export function checkCoherence(n: Nutrients): CoherenceResult {
  const messages: string[] = [];
  let status: CoherenceResult['status'] = 'ok';

  // On compare aux kcal « d'origine » ; si seules les kJ sont connues, on les convertit.
  const declared =
    n.energyKcal.v !== null ? n.energyKcal.v : n.energyKj.v !== null ? kjToKcal(n.energyKj.v) : null;
  const computed = computedKcal(n);
  let gap: number | null = null;

  if (declared === null || computed === null) {
    status = 'unknown';
  } else {
    const diff = Math.abs(declared - computed);
    const ref = Math.max(declared, computed);
    gap = ref > 0 ? diff / ref : 0;
    if (diff > 10 && gap > 0.15) {
      status = 'warning';
      messages.push(
        `Calories annoncées : ${Math.round(declared)} kcal, calculées d'après les macros : ${Math.round(computed)} kcal (écart ${Math.round(gap * 100)} %).`,
      );
    }
  }

  const kcal = n.energyKcal;
  const kj = n.energyKj;
  if (kcal.v !== null && kj.v !== null && kcal.src !== 'calc' && kj.src !== 'calc' && kcal.v > 0) {
    const ratio = kj.v / kcal.v;
    if (Math.abs(ratio - KJ_PER_KCAL) / KJ_PER_KCAL > 0.06) {
      status = 'warning';
      messages.push(
        `kcal et kJ ne correspondent pas : ${formatNumber(kcal.v, 0)} kcal devraient faire environ ${Math.round(kcalToKj(kcal.v))} kJ, pas ${formatNumber(kj.v, 0)} kJ.`,
      );
    }
  }

  const mass = (['proteins', 'carbohydrates', 'fat', 'fiber', 'salt', 'alcohol'] as const).reduce(
    (s, k) => s + (n[k].v ?? 0),
    0,
  );
  if (mass > 100.5) {
    status = 'warning';
    messages.push(`Total des nutriments supérieur à 100 g pour 100 g (${formatNumber(mass, 1)} g).`);
  }
  if (n.sugars.v !== null && n.carbohydrates.v !== null && n.sugars.v > n.carbohydrates.v + 0.5) {
    status = 'warning';
    messages.push('Les sucres dépassent les glucides.');
  }
  if (n.saturatedFat.v !== null && n.fat.v !== null && n.saturatedFat.v > n.fat.v + 0.5) {
    status = 'warning';
    messages.push('Les acides gras saturés dépassent les lipides.');
  }

  return { status, declared, computed, gap, messages };
}

// ---------- Affichage ----------

export function formatNumber(x: number, decimals: number): string {
  const f = Math.pow(10, decimals);
  const r = Math.round(x * f) / f;
  return r.toLocaleString('fr-FR', { maximumFractionDigits: decimals, useGrouping: false });
}

/** Nombre de décimales d'affichage par nutriment. */
export function decimalsFor(k: NutrientKey, value: number): number {
  if (k === 'energyKcal' || k === 'energyKj') return 0;
  if (k === 'salt') return 2;
  return value >= 100 ? 0 : 1;
}

/** Texte affiché pour une valeur pour 100 g. */
export function formatNV(k: NutrientKey, nv: NV): string {
  if (nv.q === 'traces') return 'traces';
  if (nv.q === 'lt') return `< ${formatNumber(nv.max ?? 0, 2)} ${NUTRIENT_UNITS[k]}`;
  if (nv.v === null) return 'inconnue';
  return `${formatNumber(nv.v, decimalsFor(k, nv.v))} ${NUTRIENT_UNITS[k]}`;
}

/** Texte affiché pour une valeur calculée sur une quantité. */
export function formatQty(k: NutrientKey, q: QtyValue): string {
  if (q.v === null) return 'inconnue';
  if (q.traces) return 'traces';
  if (q.max !== undefined) return `< ${formatNumber(q.max, 2)} ${NUTRIENT_UNITS[k]}`;
  const s = `${formatNumber(q.v, decimalsFor(k, q.v))} ${NUTRIENT_UNITS[k]}`;
  return q.min ? `≥ ${s}` : s;
}
