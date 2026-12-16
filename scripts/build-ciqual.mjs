// Convertit la table Ciqual officielle (fichiers XML de l'Anses) en un petit JSON pour l'app.
//
// Source : Anses, Table de composition nutritionnelle des aliments Ciqual 2025,
//          https://doi.org/10.57745/RDMHWY — Licence Ouverte Etalab 2.0.
// Fichiers à télécharger (onglet « Fichiers ») dans un même dossier :
//   alim_2025_11_03.xml, compo_2025_11_03.xml, const_2025_11_03.xml
//
// Usage : node scripts/build-ciqual.mjs <dossier-des-xml>
// Sortie : public/ciqual.json
//
// Règles de conversion (aucune valeur inventée) :
//   - « - » ou constituant absent → null (inconnue)
//   - « traces »                 → "t"
//   - « < 0,5 »                  → "<0.5"
//   - « 12,3 »                   → 12.3

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) {
  console.error('Usage : node scripts/build-ciqual.mjs <dossier-des-xml>');
  process.exit(1);
}

// Constituants gardés, dans l'ordre de NUTRIENT_KEYS (src/lib/nutrients.ts).
const CONSTITUENTS = [
  ['energyKcal', '328'], // Energie, Règlement UE N° 1169/2011 (kcal/100 g)
  ['energyKj', '327'], // Energie, Règlement UE N° 1169/2011 (kJ/100 g)
  ['proteins', '25003'], // Protéines, N x 6.25 (comme sur les étiquettes, règlement UE)
  ['carbohydrates', '31000'], // Glucides
  ['sugars', '32000'], // Sucres
  ['fat', '40000'], // Lipides
  ['saturatedFat', '40302'], // AG saturés
  ['fiber', '34100'], // Fibres alimentaires
  ['salt', '10004'], // Sel chlorure de sodium
  ['alcohol', '60000'], // Alcool (éthanol)
];

const find = (prefix) => {
  const f = readdirSync(dir).find((n) => n.startsWith(prefix) && n.endsWith('.xml'));
  if (!f) throw new Error(`Fichier ${prefix}*.xml introuvable dans ${dir}`);
  return join(dir, f);
};
const read = (path) => readFileSync(path, 'utf8').replace(/^﻿/, '');
const unescape = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

// Vérifie que les codes de constituants ont bien le sens attendu.
const constXml = read(find('const'));
for (const [key, code] of CONSTITUENTS) {
  const m = constXml.match(new RegExp(`<const_code>\\s*${code}\\s*</const_code>\\s*<const_nom_fr>\\s*(.*?)\\s*</const_nom_fr>`));
  if (!m) throw new Error(`Constituant ${code} (${key}) absent de const.xml`);
  console.log(`${key.padEnd(14)} ← ${code} ${unescape(m[1])}`);
}

const foods = new Map();
for (const m of read(find('alim_2')).matchAll(
  /<alim_code>\s*(\d+)\s*<\/alim_code>\s*<alim_nom_fr>\s*(.*?)\s*<\/alim_nom_fr>/gs,
)) {
  foods.set(m[1], { name: unescape(m[2]).replace(/\s+/g, ' ').trim(), values: new Map() });
}

const wanted = new Map(CONSTITUENTS.map(([key, code]) => [code, key]));
const compo = read(find('compo'));
const re =
  /<alim_code>\s*(\d+)\s*<\/alim_code>\s*<const_code>\s*(\d+)\s*<\/const_code>\s*(?:<teneur\s+missing="[^"]*"\s*\/>|<teneur>(.*?)<\/teneur>)/gs;
let rows = 0;
for (const m of compo.matchAll(re)) {
  rows++;
  const key = wanted.get(m[2]);
  const food = foods.get(m[1]);
  if (!key || !food) continue;
  food.values.set(key, encode(unescape(m[3] ?? '').trim(), m[1], key));
}

function encode(raw, food, key) {
  const s = raw.replace(/ /g, ' ').trim().toLowerCase();
  if (s === '' || s === '-') return null;
  if (s === 'traces') return 't';
  const lt = s.match(/^<\s*([0-9]+(?:,[0-9]+)?)$/);
  if (lt) return `<${lt[1].replace(',', '.')}`;
  if (/^[0-9]+(?:,[0-9]+)?$/.test(s)) return Number(s.replace(',', '.'));
  throw new Error(`Valeur non reconnue pour l'aliment ${food}, ${key} : « ${raw} »`);
}

const out = {
  name: 'Ciqual 2025',
  publisher: 'Anses',
  version: '2025-11-03',
  url: 'https://doi.org/10.57745/RDMHWY',
  license: 'Licence Ouverte Etalab 2.0',
  keys: CONSTITUENTS.map(([key]) => key),
  foods: [...foods.entries()]
    .map(([code, f]) => [Number(code), f.name, CONSTITUENTS.map(([key]) => f.values.get(key) ?? null)])
    .sort((a, b) => a[0] - b[0]),
};

const json = JSON.stringify(out);
writeFileSync(new URL('../public/ciqual.json', import.meta.url), json);
console.log(`${rows} lignes lues, ${out.foods.length} aliments, ${(json.length / 1024).toFixed(0)} Ko écrits dans public/ciqual.json`);
