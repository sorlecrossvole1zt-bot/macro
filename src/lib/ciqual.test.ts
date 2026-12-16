import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ciqualProduct, decodeCiqualValue, detectState, parseCiqual, type CiqualFile } from './ciqual';
import { checkCoherence, formatNV, NUTRIENT_KEYS, scaleNutrients } from './nutrients';
import { normalize, searchList, words } from './text';

describe('valeurs Ciqual', () => {
  it('nombre, inconnue, traces, « < x »', () => {
    expect(decodeCiqualValue(12.3)).toEqual({ v: 12.3, src: 'ciqual' });
    expect(decodeCiqualValue(0)).toEqual({ v: 0, src: 'ciqual' });
    expect(decodeCiqualValue(null)).toEqual({ v: null, src: 'ciqual' });
    expect(decodeCiqualValue('t')).toEqual({ v: 0, src: 'ciqual', q: 'traces' });
    expect(decodeCiqualValue('<0.5')).toEqual({ v: 0, src: 'ciqual', q: 'lt', max: 0.5 });
    expect(decodeCiqualValue('n’importe quoi')).toEqual({ v: null, src: 'ciqual' });
  });

  it('affichage', () => {
    expect(formatNV('fat', decodeCiqualValue('<0.5'))).toBe('< 0,5 g');
    expect(formatNV('sugars', decodeCiqualValue('t'))).toBe('traces');
    expect(formatNV('fiber', decodeCiqualValue(null))).toBe('inconnue');
  });

  it('« < x » sur une quantité : 0 compté, borne haute gardée', () => {
    const n = parseCiqual({
      name: '',
      publisher: '',
      version: '',
      url: '',
      license: '',
      keys: ['energyKcal', 'energyKj', 'proteins', 'carbohydrates', 'sugars', 'fat', 'saturatedFat', 'fiber', 'salt', 'alcohol'],
      foods: [[1, 'Courgette, crue', [16, 67, 1.2, 1.4, 't', '<0.5', null, 1.2, 0.01, 0]]],
    })[0].nutrients;
    const q = scaleNutrients(n, 200);
    expect(q.fat).toEqual({ v: 0, min: true, max: 1 });
    expect(q.sugars).toEqual({ v: 0, min: false, traces: true });
    expect(q.saturatedFat.v).toBeNull();
  });

  it('cru ou cuit d’après le nom', () => {
    expect(detectState('Riz blanc, cuit, sans sel ajouté')).toBe('cuit');
    expect(detectState('Riz blanc, cru')).toBe('cru');
    expect(detectState('Pâtes sèches, standard, crues')).toBe('cru');
    expect(detectState('Pâtes sèches, standard, cuites, sans sel ajouté')).toBe('cuit');
    expect(detectState('Poulet, viande et peau rôties/cuites au four')).toBe('cuit');
    expect(detectState('Poulet, cuisse, viande et peau crue')).toBe('cru');
    expect(detectState('Boeuf, steak haché 5% MG, grillé/poêlé')).toBe('cuit');
    expect(detectState('Riz blanc, précuit, cru')).toBe('cru');
    expect(detectState('Pomme, pulpe et peau')).toBeUndefined();
  });
});

describe('table Ciqual 2025 livrée avec l’app', () => {
  const file = JSON.parse(readFileSync(new URL('../../public/ciqual.json', import.meta.url), 'utf8')) as CiqualFile;
  const foods = parseCiqual(file);

  it('toutes les valeurs sont lisibles', () => {
    expect(file.name).toBe('Ciqual 2025');
    expect(file.keys).toEqual([...NUTRIENT_KEYS]);
    expect(foods.length).toBe(3484);
    for (const f of file.foods) {
      for (const raw of f[2]) {
        const ok = raw === null || raw === 't' || (typeof raw === 'number' && raw >= 0) || /^<\d+(\.\d+)?$/.test(String(raw));
        if (!ok) throw new Error(`Valeur illisible pour ${f[1]} : ${raw}`);
      }
    }
  });

  it('les manques restent inconnus (jamais 0)', () => {
    const unknownKcal = foods.filter((f) => f.nutrients.energyKcal.v === null);
    expect(unknownKcal.length).toBe(143);
    expect(unknownKcal.every((f) => f.nutrients.energyKj.v === null)).toBe(true);
  });

  it('le contrôle des calories ne signale que quelques fiches', () => {
    const warned = foods.filter((f) => checkCoherence(f.nutrients).status === 'warning');
    expect(warned.length).toBeLessThan(40);
    const riz = foods.find((f) => f.name === 'Riz blanc, cuit, sans sel ajouté')!;
    expect(riz.state).toBe('cuit');
    expect(checkCoherence(riz.nutrients).status).toBe('ok');
  });

  it('fiche produit Ciqual', () => {
    const p = ciqualProduct(foods.find((f) => f.name === 'Oeuf cru')!, 1);
    expect(p.id).toMatch(/^ciqual:\d+$/);
    expect(p.origin).toBe('ciqual');
    expect(p.unit).toBe('g');
    expect(p.state).toBe('cru');
    expect(p.nutrients.proteins.src).toBe('ciqual');
  });

  it('recherche : riz cuit, oeufs, accents', () => {
    const find = (q: string) => searchList(foods, q, (f) => f.words, 10).map((f) => f.name);
    expect(find('riz cuit')[0]).toMatch(/^Riz .*cuit/);
    expect(find('riz cuit').every((n) => /cuit/.test(n))).toBe(true);
    expect(find('oeufs')).toContain('Oeuf cru');
    expect(find('œuf')).toContain('Oeuf cru');
    expect(find('pates cuites')[0]).toMatch(/^Pâtes/);
    expect(find('poulet cru').length).toBeGreaterThan(0);
    expect(find('zzzz')).toEqual([]);
  });
});

describe('texte', () => {
  it('normalisation', () => {
    expect(normalize('  Pâtes  SÈCHES, crues ')).toBe('pates seches crues');
    expect(normalize('Bœuf')).toBe('boeuf');
    expect(words('Oeufs brouillés')).toEqual(['oeufs', 'brouilles']);
  });
});
