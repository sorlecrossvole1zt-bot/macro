import Dexie, { type EntityTable } from 'dexie';
import { barcodeVariants } from './barcode';
import type { Goals } from './goals';
import type { Entry } from './journal';
import type { Product } from './product';
import type { Weight } from './stats';

export interface Meta {
  key: string;
  value: unknown;
}

export interface Day {
  date: string;
  /** Journée mal notée : exclue des moyennes (étape 3). */
  incomplete?: boolean;
}

/** Résultats d'une recherche Open Food Facts, gardés pour le hors-ligne. */
export interface SearchCache {
  q: string;
  at: number;
  products: Product[];
  count: number;
}

/** Base locale IndexedDB. Rien ne quitte l'appareil. */
export class MacroDB extends Dexie {
  products!: EntityTable<Product, 'id'>;
  entries!: EntityTable<Entry, 'id'>;
  days!: EntityTable<Day, 'date'>;
  searches!: EntityTable<SearchCache, 'q'>;
  weights!: EntityTable<Weight, 'date'>;
  meta!: EntityTable<Meta, 'key'>;

  constructor(name = 'macro') {
    super(name);
    this.version(1).stores({
      products: 'id, *barcodes, name, updatedAt, favorite',
      meta: 'key',
    });
    this.version(2).stores({
      products: 'id, *barcodes, name, updatedAt, lastUsedAt',
      entries: 'id, date, productId',
      days: 'date',
      searches: 'q, at',
    });
    this.version(3).stores({
      weights: 'date',
    });
  }
}

export const db = new MacroDB();

export async function findByBarcode(code: string, database: MacroDB = db): Promise<Product | undefined> {
  const found = await database.products.where('barcodes').anyOf(barcodeVariants(code)).toArray();
  // Une fiche corrigée ou saisie par toi passe avant une fiche Open Food Facts.
  return found.sort((a, b) => b.updatedAt - a.updatedAt)[0];
}

/** Enregistre une fiche venue d'une recherche, sans écraser une fiche déjà gardée (et peut-être corrigée). */
export async function keepProduct(p: Product, database: MacroDB = db): Promise<Product> {
  const existing = await database.products.get(p.id);
  if (existing) return existing;
  await database.products.put(p);
  return p;
}

export async function getGoals(database: MacroDB = db): Promise<Goals | undefined> {
  return (await database.meta.get('goals'))?.value as Goals | undefined;
}

/** Demande au navigateur de ne pas effacer les données (Safari peut sinon les purger). */
export async function requestPersistentStorage(): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}
