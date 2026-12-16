// Table Ciqual 2025 (Anses), aliments bruts et génériques. Fichier public/ciqual.json,
// produit par scripts/build-ciqual.mjs depuis les XML officiels. Licence Ouverte Etalab 2.0.
// Toutes les valeurs sont pour 100 g.

import { completeEnergy, emptyNutrients, NUTRIENT_KEYS, type NutrientKey, type Nutrients, type NV } from './nutrients';
import type { FoodState, Product } from './product';
import { normalize, words } from './text';

/** Valeur brute du JSON : nombre, null (« - », inconnue), "t" (traces) ou "<0.5". */
export type CiqualRaw = number | string | null;

export interface CiqualFile {
  name: string;
  publisher: string;
  version: string;
  url: string;
  license: string;
  keys: NutrientKey[];
  foods: [number, string, CiqualRaw[]][];
}

export interface CiqualFood {
  code: number;
  name: string;
  state?: FoodState;
  nutrients: Nutrients;
  /** Mots du nom, préparés pour la recherche. */
  words: string[];
}

export const CIQUAL_CREDIT = 'Anses, Table de composition nutritionnelle des aliments Ciqual 2025';
export const CIQUAL_URL = 'https://ciqual.anses.fr';

export function decodeCiqualValue(raw: CiqualRaw): NV {
  if (raw === null) return { v: null, src: 'ciqual' };
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? { v: raw, src: 'ciqual' } : { v: null, src: 'ciqual' };
  if (raw === 't') return { v: 0, src: 'ciqual', q: 'traces' };
  if (raw.startsWith('<')) {
    const max = Number(raw.slice(1));
    if (Number.isFinite(max) && max >= 0) return { v: 0, src: 'ciqual', q: 'lt', max };
  }
  // Valeur illisible : inconnue plutôt qu'inventée.
  return { v: null, src: 'ciqual' };
}

const COOKED = /^(cuit|precuit|bouilli|roti|grille|poele|frit|braise|saute|mijote|vapeur)(e|s|es|ee|ees)?$/;
const RAW = /^crue?s?$/;

/** Cru ou cuit d'après le nom Ciqual (« Riz blanc, cuit », « Poulet, viande crue »). */
export function detectState(name: string): FoodState | undefined {
  const ws = normalize(name).split(' ');
  const cooked = ws.some((w) => COOKED.test(w) && w !== 'precuit');
  const raw = ws.some((w) => RAW.test(w));
  if (cooked && !raw) return 'cuit';
  if (raw && !cooked) return 'cru';
  return undefined;
}

export function parseCiqual(file: CiqualFile): CiqualFood[] {
  return file.foods.map(([code, name, values]) => {
    const n = emptyNutrients('ciqual');
    file.keys.forEach((k, i) => {
      if ((NUTRIENT_KEYS as readonly string[]).includes(k)) n[k] = decodeCiqualValue(values[i] ?? null);
    });
    return { code, name, state: detectState(name), nutrients: completeEnergy(n), words: words(name) };
  });
}

/** Fiche produit créée la première fois qu'on utilise un aliment Ciqual (modifiable ensuite). */
export function ciqualProduct(food: CiqualFood, now = Date.now()): Product {
  return {
    id: ciqualId(food.code),
    origin: 'ciqual',
    barcodes: [],
    name: food.name,
    unit: 'g',
    state: food.state,
    nutrients: food.nutrients,
    portions: [],
    createdAt: now,
    updatedAt: now,
  };
}

export const ciqualId = (code: number) => `ciqual:${code}`;

let loading: Promise<CiqualFood[]> | null = null;

/** Charge la table (mise en cache par l'app pour le hors-ligne). */
export function loadCiqual(): Promise<CiqualFood[]> {
  loading ??= fetch(`${import.meta.env.BASE_URL}ciqual.json`)
    .then((r) => {
      if (!r.ok) throw new Error(`ciqual.json : ${r.status}`);
      return r.json() as Promise<CiqualFile>;
    })
    .then(parseCiqual)
    .catch((e) => {
      loading = null;
      throw e;
    });
  return loading;
}
