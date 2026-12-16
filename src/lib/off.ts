// Client Open Food Facts (API v3, lecture seule, sans compte).
// Doc : https://openfoodfacts.github.io/openfoodfacts-server/api/
// - Limite : 15 lectures de produit / min et 10 recherches / min par utilisateur.
// - CORS autorisé (Access-Control-Allow-Origin: *).
// - Un navigateur ne peut pas changer son User-Agent : on ajoute app_name / app_version
//   dans l'URL pour identifier l'app, sans aucune donnée personnelle.
// - Données sous licence ODbL, attribution obligatoire (voir écran « À propos »).

import { emptyNutrients, type Nutrients, type NutrientKey } from './nutrients';
import type { Portion, Product, Unit } from './product';
import { RateLimiter } from './rateLimit';

export const OFF_HOST = 'https://world.openfoodfacts.org';
const APP_NAME = 'Macro';
declare const __APP_VERSION__: string;
const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';

const FIELDS = [
  'code',
  'product_name',
  'product_name_fr',
  'generic_name_fr',
  'brands',
  'quantity',
  'product_quantity',
  'product_quantity_unit',
  'serving_size',
  'serving_quantity',
  'serving_quantity_unit',
  'nutriments',
  'nutrition_data_per',
  'no_nutrition_data',
  'image_front_small_url',
].join(',');

export const productLimiter = new RateLimiter(15, 60_000);
export const searchLimiter = new RateLimiter(10, 60_000);

/** Recherche par nom (service « search-a-licious » d'Open Food Facts). */
export const SEARCH_HOST = 'https://search.openfoodfacts.org';

export function offProductUrl(code: string): string {
  return `${OFF_HOST}/product/${encodeURIComponent(code)}`;
}

export type OffLookup =
  | { status: 'found'; product: Product }
  | { status: 'not_found' }
  | { status: 'rate_limited'; retryInMs: number }
  | { status: 'offline' }
  | { status: 'error'; message: string };

export async function fetchOffProduct(code: string, fetchFn: typeof fetch = fetch): Promise<OffLookup> {
  const wait = productLimiter.tryAcquire();
  if (wait > 0) return { status: 'rate_limited', retryInMs: wait };
  const url = `${OFF_HOST}/api/v3/product/${encodeURIComponent(code)}?fields=${FIELDS}&app_name=${APP_NAME}&app_version=${encodeURIComponent(APP_VERSION)}`;
  let res: Response;
  try {
    res = await fetchFn(url, { headers: { Accept: 'application/json' } });
  } catch {
    return typeof navigator !== 'undefined' && !navigator.onLine
      ? { status: 'offline' }
      : { status: 'error', message: 'Open Food Facts ne répond pas. Vérifie ta connexion.' };
  }
  if (res.status === 404) return { status: 'not_found' };
  if (res.status === 429 || res.status === 503) return { status: 'rate_limited', retryInMs: 60_000 };
  if (!res.ok) return { status: 'error', message: `Erreur Open Food Facts (${res.status}).` };
  const json = (await res.json()) as { status?: string; product?: OffProduct };
  if (!json.product || json.status === 'failure') return { status: 'not_found' };
  return { status: 'found', product: mapOffProduct(json.product, code) };
}

export interface OffProduct {
  code?: string;
  product_name?: string;
  product_name_fr?: string;
  generic_name_fr?: string;
  brands?: string | string[];
  quantity?: string;
  product_quantity?: number | string;
  product_quantity_unit?: string;
  serving_size?: string;
  serving_quantity?: number | string;
  serving_quantity_unit?: string;
  nutriments?: Record<string, unknown>;
  nutrition_data_per?: string;
  no_nutrition_data?: string | boolean;
  image_front_small_url?: string;
}

/** Champ Open Food Facts (pour 100 g/ml) correspondant à chaque nutriment. */
const OFF_KEYS: Record<NutrientKey, string> = {
  energyKcal: 'energy-kcal_100g',
  energyKj: 'energy-kj_100g',
  proteins: 'proteins_100g',
  carbohydrates: 'carbohydrates_100g',
  sugars: 'sugars_100g',
  fat: 'fat_100g',
  saturatedFat: 'saturated-fat_100g',
  fiber: 'fiber_100g',
  salt: 'salt_100g',
  alcohol: 'alcohol_100g',
};

function num(x: unknown): number | null {
  if (typeof x === 'number') return Number.isFinite(x) && x >= 0 ? x : null;
  if (typeof x === 'string' && x.trim() !== '') {
    const n = Number(x.replace(',', '.'));
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  return null;
}

/** Traduit une fiche Open Food Facts. Un champ absent reste « inconnu » (null), jamais 0. */
export function mapOffNutrients(nutriments: Record<string, unknown> | undefined): Nutrients {
  const n = emptyNutrients('off');
  if (!nutriments) return n;
  for (const [k, offKey] of Object.entries(OFF_KEYS) as [NutrientKey, string][]) {
    n[k] = { v: num(nutriments[offKey]), src: 'off' };
  }
  // Anciennes fiches : seule « energy_100g » (toujours en kJ) est remplie.
  if (n.energyKj.v === null) {
    const unit = String(nutriments['energy_unit'] ?? 'kJ').toLowerCase();
    const e = num(nutriments['energy_100g']);
    if (e !== null && unit !== 'kcal') n.energyKj = { v: e, src: 'off' };
  }
  // L'alcool est souvent absent pour les produits sans alcool : il reste inconnu, ce qui est honnête.
  return n;
}

export function mapOffProduct(p: OffProduct, scannedCode: string): Product {
  const code = p.code || scannedCode;
  const unit: Unit = (p.product_quantity_unit || '').toLowerCase() === 'ml' ? 'ml' : 'g';
  const brands = (Array.isArray(p.brands) ? p.brands : (p.brands ?? '').split(','))
    .map(cleanBrand)
    .filter(Boolean)
    .join(', ');
  const portions: Portion[] = [];
  const serving = num(p.serving_quantity);
  if (serving !== null && serving > 0) {
    portions.push({
      id: 'off-serving',
      label: servingLabel(p.serving_size),
      qty: serving,
      src: 'off',
    });
  }
  const noData = p.no_nutrition_data === true || p.no_nutrition_data === 'on';
  const nutrients = noData ? emptyNutrients('off') : mapOffNutrients(p.nutriments);
  const now = Date.now();
  return {
    id: `off:${code}`,
    origin: 'off',
    barcodes: [...new Set([code, scannedCode])],
    name: (p.product_name_fr || p.product_name || p.generic_name_fr || '').trim() || 'Produit sans nom',
    brand: brands || undefined,
    unit,
    nutrients,
    offNutrients: nutrients,
    portions,
    imageUrl: p.image_front_small_url,
    createdAt: now,
    updatedAt: now,
    offFetchedAt: now,
  };
}

const PURE_QTY = /^\d+(?:[.,]\d+)?\s*(?:g|gr|ml|cl|l|kg)\.?$/i;

/** Nom de la portion : « 1 Cup (150 g) » → « 1 Cup » ; « 150 g » → « 1 portion » (la quantité est affichée à côté). */
export function servingLabel(size: string | undefined): string {
  const s = (size ?? '').trim();
  if (!s || PURE_QTY.test(s)) return '1 portion';
  const named = s.replace(/\s*\([^)]*\)\s*$/, '').trim();
  return named && !PURE_QTY.test(named) && /[a-zà-ÿ]/i.test(named) ? named : '1 portion';
}

/** « xx:golden-sun » (format de la recherche) → « Golden sun ». */
export function cleanBrand(raw: string): string {
  let b = raw.trim().replace(/^[a-z]{2}:/, '');
  if (!b.includes(' ')) b = b.replace(/-/g, ' ');
  if (b === b.toLowerCase()) b = b.charAt(0).toUpperCase() + b.slice(1);
  return b.trim();
}

export type OffSearch =
  | { status: 'ok'; products: Product[]; count: number }
  | { status: 'rate_limited'; retryInMs: number }
  | { status: 'offline' }
  | { status: 'error'; message: string };

/**
 * Recherche par nom. À n'appeler que sur validation (jamais à chaque lettre) :
 * Open Food Facts limite à 10 recherches par minute.
 */
export async function searchOff(query: string, fetchFn: typeof fetch = fetch, pageSize = 24): Promise<OffSearch> {
  const wait = searchLimiter.tryAcquire();
  if (wait > 0) return { status: 'rate_limited', retryInMs: wait };
  const url = `${SEARCH_HOST}/search?q=${encodeURIComponent(query)}&langs=fr&page_size=${pageSize}&fields=${FIELDS}`;
  let res: Response;
  try {
    res = await fetchFn(url, { headers: { Accept: 'application/json' } });
  } catch {
    return typeof navigator !== 'undefined' && !navigator.onLine
      ? { status: 'offline' }
      : { status: 'error', message: 'Open Food Facts ne répond pas. Vérifie ta connexion.' };
  }
  if (res.status === 429 || res.status === 503) return { status: 'rate_limited', retryInMs: 60_000 };
  if (!res.ok) return { status: 'error', message: `Erreur de recherche Open Food Facts (${res.status}).` };
  const json = (await res.json()) as { hits?: OffProduct[]; count?: number };
  const products = (json.hits ?? [])
    .filter((h): h is OffProduct & { code: string } => typeof h.code === 'string' && h.code !== '')
    .map((h) => mapOffProduct(h, h.code));
  // Les fiches sans calories passent en fin de liste.
  const known = (p: Product) => (p.nutrients.energyKcal.v !== null ? 0 : 1);
  products.sort((a, b) => known(a) - known(b));
  return { status: 'ok', products, count: json.count ?? products.length };
}
