# Macro

Suivi des calories et des macros, en français. Application web installable (PWA), hors ligne, sans compte ni serveur : toutes les données restent sur l'appareil.

> Étape 1 (test) : scan de code-barres et fiches produits. Journal, Ciqual et objectifs arrivent ensuite.

## Données

- Produits emballés : [Open Food Facts](https://world.openfoodfacts.org), licence [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Les données peuvent contenir des erreurs.
- Aucune valeur nutritionnelle n'est inventée : une donnée absente s'affiche « inconnue ».

## Développement

```bash
npm install
npm test        # tests des calculs
npm run dev     # serveur local
```

Chaque `git push` sur `main` lance les tests, construit l'app et la publie sur GitHub Pages.
