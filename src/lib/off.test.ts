import { describe, expect, it } from 'vitest';
import { barcodeVariants, isValidGtin } from './barcode';
import { cleanBrand, fetchOffProduct, mapOffNutrients, mapOffProduct, searchOff, servingLabel } from './off';
import { applyEdits, mergeOffRefresh } from './product';
import { RateLimiter } from './rateLimit';

describe('Open Food Facts → fiche', () => {
  it('un champ absent reste inconnu, jamais 0', () => {
    const n = mapOffNutrients({ 'energy-kcal_100g': 63, proteins_100g: 11, fat_100g: 0 });
    expect(n.energyKcal.v).toBe(63);
    expect(n.fat.v).toBe(0); // un vrai 0 reste 0
    expect(n.carbohydrates.v).toBeNull();
    expect(n.fiber.v).toBeNull();
    expect(n.alcohol.v).toBeNull();
    expect(n.proteins.src).toBe('off');
  });

  it('anciennes fiches : energy_100g est en kJ', () => {
    const n = mapOffNutrients({ energy_100g: 1500, energy_unit: 'kJ' });
    expect(n.energyKj.v).toBe(1500);
    expect(n.energyKcal.v).toBeNull();
  });

  it('valeurs texte et négatives', () => {
    const n = mapOffNutrients({ proteins_100g: '12,5', fat_100g: -1, sugars_100g: '' });
    expect(n.proteins.v).toBe(12.5);
    expect(n.fat.v).toBeNull();
    expect(n.sugars.v).toBeNull();
  });

  it('produit complet : nom FR, unité ml, portion', () => {
    const p = mapOffProduct(
      {
        code: '4056489000001',
        product_name: 'Milk drink',
        product_name_fr: 'Boisson lactée',
        brands: 'Milbona',
        product_quantity_unit: 'ml',
        serving_size: '250 ml',
        serving_quantity: 250,
        nutriments: { 'energy-kcal_100g': 60 },
      },
      '4056489000001',
    );
    expect(p.id).toBe('off:4056489000001');
    expect(p.name).toBe('Boisson lactée');
    expect(p.unit).toBe('ml');
    expect(p.portions).toEqual([{ id: 'off-serving', label: '1 portion', qty: 250, src: 'off' }]);
  });

  it('« pas de données nutritionnelles » = tout inconnu', () => {
    const p = mapOffProduct({ code: '1', no_nutrition_data: 'on', nutriments: { 'energy-kcal_100g': 0 } }, '1');
    expect(p.nutrients.energyKcal.v).toBeNull();
  });

  it('gère 404, réseau coupé et limite de requêtes', async () => {
    const notFound = (async () => new Response('{}', { status: 404 })) as typeof fetch;
    expect((await fetchOffProduct('3017620422003', notFound)).status).toBe('not_found');
    const limited = (async () => new Response('', { status: 429 })) as typeof fetch;
    expect((await fetchOffProduct('3017620422003', limited)).status).toBe('rate_limited');
    const ok = (async () =>
      new Response(JSON.stringify({ status: 'success', product: { code: '3017620422003', product_name: 'Nutella' } }), {
        status: 200,
      })) as typeof fetch;
    const r = await fetchOffProduct('3017620422003', ok);
    expect(r.status).toBe('found');
  });
});

describe('modifications de fiche', () => {
  const off = mapOffNutrients({ 'energy-kcal_100g': 100, proteins_100g: 10, carbohydrates_100g: 10, fat_100g: 2 });

  it('seuls les champs changés deviennent « corrigé par toi »', () => {
    const edited = structuredClone(off);
    edited.proteins = { v: 12, src: 'user' };
    const out = applyEdits(off, edited, 'user');
    expect(out.proteins).toEqual({ v: 12, src: 'user' });
    expect(out.carbohydrates.src).toBe('off');
    // kJ absent : recalculé depuis les kcal
    expect(out.energyKj.src).toBe('calc');
    expect(out.energyKj.v).toBeCloseTo(418.4, 6);
  });

  it('modifier les kcal recalcule les kJ convertis', () => {
    const before = applyEdits(off, structuredClone(off), 'user');
    const edited = structuredClone(before);
    edited.energyKcal = { v: 120, src: 'user' };
    edited.energyKj = { v: null, src: 'user' }; // champ converti affiché vide
    const out = applyEdits(before, edited, 'user');
    expect(out.energyKcal).toEqual({ v: 120, src: 'user' });
    expect(out.energyKj.v).toBeCloseTo(502.08, 6);
  });

  it('actualiser depuis OFF garde tes corrections', () => {
    const current = structuredClone(off);
    current.proteins = { v: 12, src: 'user' };
    const fresh = mapOffNutrients({ 'energy-kcal_100g': 105, proteins_100g: 9, carbohydrates_100g: 11, fat_100g: 2 });
    const out = mergeOffRefresh(current, fresh);
    expect(out.proteins).toEqual({ v: 12, src: 'user' });
    expect(out.energyKcal.v).toBe(105);
  });
});

describe('codes-barres', () => {
  it('clé de contrôle', () => {
    expect(isValidGtin('3017620422003')).toBe(true);
    expect(isValidGtin('3017620422004')).toBe(false);
    expect(isValidGtin('96385074')).toBe(true); // EAN-8
    expect(isValidGtin('036000291452')).toBe(true); // UPC-A
    expect(isValidGtin('123')).toBe(false);
  });
  it('UPC-A et EAN-13 équivalents', () => {
    expect(barcodeVariants('036000291452')).toEqual(['036000291452', '0036000291452']);
    expect(barcodeVariants('0036000291452')).toEqual(['0036000291452', '036000291452']);
  });
});

describe('limite de requêtes', () => {
  it('15 par minute puis attente', () => {
    let t = 0;
    const l = new RateLimiter(15, 60_000, () => t);
    for (let i = 0; i < 15; i++) expect(l.tryAcquire()).toBe(0);
    expect(l.tryAcquire()).toBe(60_000);
    t = 30_000;
    expect(l.tryAcquire()).toBe(30_000);
    t = 60_000;
    expect(l.tryAcquire()).toBe(0);
  });
});

describe('nom de portion', () => {
  it('garde le nom, pas la quantité répétée', () => {
    expect(servingLabel('1 Cup (150 g)')).toBe('1 Cup');
    expect(servingLabel('2 biscuits (20 g)')).toBe('2 biscuits');
    expect(servingLabel('150g')).toBe('1 portion');
    expect(servingLabel('250 ml')).toBe('1 portion');
    expect(servingLabel('30 g (2 biscuits)')).toBe('1 portion');
    expect(servingLabel(undefined)).toBe('1 portion');
  });
});

describe('recherche Open Food Facts par nom', () => {
  it('marques au format de la recherche', () => {
    expect(cleanBrand('xx:milbona')).toBe('Milbona');
    expect(cleanBrand('xx:golden-sun')).toBe('Golden sun');
    expect(cleanBrand('xx:Siggi’s')).toBe('Siggi’s');
    expect(cleanBrand(' Lidl')).toBe('Lidl');
    const p = mapOffProduct({ code: '1', brands: ['xx:milbona', 'xx:lidl'] }, '1');
    expect(p.brand).toBe('Milbona, Lidl');
  });

  it('transforme les résultats, fiches sans calories en dernier', async () => {
    let url = '';
    const fake = (async (u: string) => {
      url = u;
      return new Response(
        JSON.stringify({
          count: 3,
          hits: [
            { code: '111', product_name: 'Skyr sans valeurs', brands: ['xx:milbona'], nutriments: {} },
            { code: '222', product_name: 'Skyr', brands: ['xx:milbona'], nutriments: { 'energy-kcal_100g': 57 } },
            { product_name: 'Sans code' },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const r = await searchOff('skyr milbona', fake);
    expect(url).toContain('search.openfoodfacts.org/search?q=skyr%20milbona');
    expect(url).not.toContain('app_name'); // refusé par ce service
    expect(r.status).toBe('ok');
    if (r.status !== 'ok') return;
    expect(r.products.map((p) => p.id)).toEqual(['off:222', 'off:111']);
    expect(r.products[1].nutrients.energyKcal.v).toBeNull(); // pas de 0 inventé
    expect(r.count).toBe(3);
  });

  it('limite de 10 recherches par minute', () => {
    const l = new RateLimiter(10, 60_000, () => 0);
    for (let i = 0; i < 10; i++) expect(l.tryAcquire()).toBe(0);
    expect(l.tryAcquire()).toBeGreaterThan(0);
  });
});
