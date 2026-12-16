import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../lib/db';
import { checkCoherence, formatNV } from '../lib/nutrients';
import { searchList } from '../lib/text';
import { go } from '../router';

/** Mes aliments : fiches scannées, saisies ou utilisées. */
export function Foods() {
  const products = useLiveQuery(() => db.products.orderBy('updatedAt').reverse().toArray(), [], []);
  const [filter, setFilter] = useState('');
  const shown = filter.trim() ? searchList(products, filter, (p) => `${p.name} ${p.brand ?? ''}`, 500) : products;

  return (
    <div className="screen">
      <header className="page-title">
        <span className="eyebrow">Ma base</span>
        <h1>Aliments</h1>
      </header>

      <div className="card stack">
        <button className="btn primary big" onClick={() => go('/scan')}>
          Scanner un code-barres
        </button>
        <div className="row">
          <button className="btn" onClick={() => go('/code')}>
            Taper un code
          </button>
          <button className="btn" onClick={() => go('/nouveau')}>
            Fiche manuelle
          </button>
        </div>
      </div>

      <section className="card">
        <h3>Mes aliments ({products.length})</h3>
        {products.length > 5 && (
          <input
            className="search"
            placeholder="Filtrer"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            aria-label="Filtrer les produits"
          />
        )}
        {products.length === 0 && (
          <p className="muted">Aucun aliment pour l’instant. Les produits scannés et les aliments ajoutés au journal apparaissent ici.</p>
        )}
        <ul className="list">
          {shown.map((p) => (
            <li key={p.id}>
              <button className="item" onClick={() => go(`/p/${encodeURIComponent(p.id)}`)}>
                <span>
                  {p.favorite && '★ '}
                  {p.name}
                  {p.state && <span className="badge strong">{p.state}</span>}
                  {checkCoherence(p.nutrients).status === 'warning' && <span className="badge">à vérifier</span>}
                  <br />
                  <span className="muted small">{p.brand}</span>
                </span>
                <span className="muted small">
                  {formatNV('energyKcal', p.nutrients.energyKcal)} / 100 {p.unit}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
