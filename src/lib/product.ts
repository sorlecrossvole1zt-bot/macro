import { completeEnergy, type Nutrients, NUTRIENT_KEYS, type NV, type Source } from './nutrients';

export type Unit = 'g' | 'ml';
export type FoodState = 'cru' | 'cuit';

/** Une portion nommée : « 1 yaourt » = 125 g. */
export interface Portion {
  id: string;
  label: string;
  /** Quantité en g ou ml (selon l'unité du produit). */
  qty: number;
  src: Source;
}

export interface Product {
  /** 'off:<code>' pour Open Food Facts, 'u:<uuid>' pour une fiche perso, 'ciqual:<code>' pour Ciqual. */
  id: string;
  origin: 'off' | 'label' | 'ciqual';
  /** Codes-barres connus (scanné + code renvoyé par Open Food Facts). */
  barcodes: string[];
  name: string;
  brand?: string;
  unit: Unit;
  state?: FoodState;
  /** Valeurs pour 100 g ou 100 ml. */
  nutrients: Nutrients;
  /** Valeurs telles que reçues d'Open Food Facts, pour pouvoir revenir en arrière. */
  offNutrients?: Nutrients;
  portions: Portion[];
  imageUrl?: string;
  favorite?: boolean;
  /** Dernière quantité utilisée (préremplie au prochain ajout). */
  lastQty?: { amount: number; portionId?: string };
  /** Dernier ajout au journal (liste « Récents »). */
  lastUsedAt?: number;
  createdAt: number;
  updatedAt: number;
  offFetchedAt?: number;
}

export function newId(): string {
  return crypto.randomUUID();
}

/**
 * Applique les valeurs saisies dans le formulaire.
 * - Un champ différent de la valeur d'origine devient « corrigé par toi » (ou « étiquette » pour une fiche perso).
 * - Un champ inchangé garde sa source.
 * - kcal ou kJ manquant est recalculé depuis l'autre (source « converti »).
 */
export function applyEdits(previous: Nutrients, edited: Nutrients, editSource: Source): Nutrients {
  const out = {} as Nutrients;
  for (const k of NUTRIENT_KEYS) {
    const wasCalc = previous[k].src === 'calc';
    // Une valeur « convertie » est affichée vide dans le formulaire : on la compare comme inconnue.
    const before: NV = wasCalc ? { v: null, src: editSource } : previous[k];
    const after = edited[k];
    out[k] = sameValue(before, after) ? before : { ...after, src: editSource };
  }
  return completeEnergy(out);
}

export function sameValue(a: NV, b: NV): boolean {
  return a.v === b.v && (a.q ?? null) === (b.q ?? null) && (a.max ?? null) === (b.max ?? null);
}

/**
 * Nouvelles données Open Food Facts reçues pour un produit déjà en cache :
 * on met à jour tout sauf les valeurs que tu as corrigées toi-même.
 */
export function mergeOffRefresh(current: Nutrients, fresh: Nutrients): Nutrients {
  const out = {} as Nutrients;
  for (const k of NUTRIENT_KEYS) out[k] = current[k].src === 'user' ? current[k] : fresh[k];
  return out;
}
