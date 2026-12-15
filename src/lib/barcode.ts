// Codes-barres EAN-13 / EAN-8 / UPC-A / UPC-E.

/** Garde uniquement les chiffres. */
export function cleanBarcode(raw: string): string {
  return raw.replace(/\D/g, '');
}

/** Vérifie la clé de contrôle GS1 (EAN-8, UPC-A, EAN-13, GTIN-14). */
export function isValidGtin(code: string): boolean {
  if (!/^\d+$/.test(code) || ![8, 12, 13, 14].includes(code.length)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop()!;
  let sum = 0;
  // En partant de la droite (hors clé), poids 3, 1, 3, 1…
  for (let i = digits.length - 1, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) sum += digits[i] * w;
  return (10 - (sum % 10)) % 10 === check;
}

/**
 * Variantes d'un même code pour la recherche locale :
 * un UPC-A (12 chiffres) correspond à l'EAN-13 précédé d'un 0.
 */
export function barcodeVariants(code: string): string[] {
  const c = cleanBarcode(code);
  const out = new Set<string>([c]);
  if (c.length === 12) out.add('0' + c);
  if (c.length === 13 && c.startsWith('0')) out.add(c.slice(1));
  return [...out];
}
