// Recherche locale par nom : sans accents, sans majuscules, pluriels simples tolérés.

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9%]+/g, ' ')
    .trim();
}

export function words(s: string): string[] {
  return normalize(s).split(' ').filter(Boolean);
}

/** « oeuf » et « oeufs », « gateau » et « gateaux » : même mot au pluriel près. */
const plural = (a: string, b: string) => a.length > 2 && (b === a + 's' || b === a + 'x');

/**
 * Score d'un nom pour une recherche (plus haut = mieux), ou null s'il ne correspond pas.
 * Chaque mot tapé doit être le début d'un mot du nom (« pou cui » trouve « Poulet, cuit »).
 */
export function matchScore(queryWords: string[], nameWords: string[]): number | null {
  if (queryWords.length === 0) return null;
  let score = 0;
  for (const q of queryWords) {
    let best = 0;
    for (const w of nameWords) {
      if (w === q) best = Math.max(best, 3);
      else if (plural(w, q) || plural(q, w)) best = Math.max(best, 2);
      else if (w.startsWith(q)) best = Math.max(best, 1);
    }
    if (best === 0) return null;
    score += best;
  }
  // Le nom commence par le premier mot tapé : « riz » → « Riz blanc » avant « Galette de riz ».
  const first = nameWords[0] ?? '';
  if (first.startsWith(queryWords[0]) || plural(first, queryWords[0])) score += 5;
  // À égalité, les noms courts (plus génériques) d'abord.
  return score - nameWords.length * 0.1;
}

/** Filtre et trie une liste selon la recherche. */
export function searchList<T>(items: T[], query: string, text: (item: T) => string | string[], limit = 50): T[] {
  const q = words(query);
  if (q.length === 0) return [];
  const scored: { item: T; score: number }[] = [];
  for (const item of items) {
    const t = text(item);
    const score = matchScore(q, Array.isArray(t) ? t : words(t));
    if (score !== null) scored.push({ item, score });
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.item);
}
