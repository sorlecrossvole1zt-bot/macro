import Dexie, { type EntityTable } from 'dexie';
import { barcodeVariants } from './barcode';
import type { Product } from './product';

export interface Meta {
  key: string;
  value: unknown;
}

/** Base locale IndexedDB. Rien ne quitte l'appareil. */
export class MacroDB extends Dexie {
  products!: EntityTable<Product, 'id'>;
  meta!: EntityTable<Meta, 'key'>;

  constructor(name = 'macro') {
    super(name);
    this.version(1).stores({
      products: 'id, *barcodes, name, updatedAt, favorite',
      meta: 'key',
    });
  }
}

export const db = new MacroDB();

export async function findByBarcode(code: string, database: MacroDB = db): Promise<Product | undefined> {
  const found = await database.products.where('barcodes').anyOf(barcodeVariants(code)).toArray();
  // Une fiche corrigée ou saisie par toi passe avant une fiche Open Food Facts.
  return found.sort((a, b) => b.updatedAt - a.updatedAt)[0];
}

/** Demande au navigateur de ne pas effacer les données (Safari peut sinon les purger). */
export async function requestPersistentStorage(): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}
