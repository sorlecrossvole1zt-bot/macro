# Macro

Suivi des calories et des macros, en français. Application web installable (PWA), hors ligne, sans compte ni serveur : toutes les données restent sur l'appareil.

> Version de test : journal du jour, objectifs, aliments bruts Ciqual, recherche Open Food Facts, repas dehors, copie de repas, récap de la semaine et du mois, suivi du poids. Recettes et sauvegardes arrivent ensuite.

## Données

- Produits emballés : [Open Food Facts](https://world.openfoodfacts.org), licence [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Les données peuvent contenir des erreurs.
- Aliments bruts : Anses, [Table de composition nutritionnelle des aliments Ciqual 2025](https://doi.org/10.57745/RDMHWY), Licence Ouverte Etalab 2.0. Le fichier `public/ciqual.json` est produit par `scripts/build-ciqual.mjs` à partir des XML officiels (voir l'en-tête du script).
- Aucune valeur nutritionnelle n'est inventée : une donnée absente s'affiche « inconnue ». « traces » et « < x » comptent 0 et le total devient un minimum.
- Chaque entrée du journal garde une copie des valeurs : modifier une fiche ne change pas les journées déjà enregistrées.

## Développement

```bash
npm install
npm test        # tests des calculs
npm run dev     # serveur local
```

Chaque `git push` sur `main` lance les tests, construit l'app et la publie sur GitHub Pages.
