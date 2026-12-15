import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../lib/db';
import { checkCoherence, formatNV } from '../lib/nutrients';
import { go } from '../router';

export function Home() {
  const products = useLiveQuery(() => db.products.orderBy('updatedAt').reverse().toArray(), [], []);
  const [filter, setFilter] = useState('');
  const f = normalize(filter);
  const shown = f ? products.filter((p) => normalize(`${p.name} ${p.brand ?? ''}`).includes(f)) : products;

  return (
    <div className="screen">
      <header className="bar">
        <span />
        <h1>Macro</h1>
        <button className="link" onClick={() => go('/a-propos')}>
          Infos
        </button>
      </header>

      <p className="card note">
        Version de test (étape 1) : scan et fiches produits. Le journal arrive à l’étape 2.
      </p>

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
        <h3>Produits enregistrés ({products.length})</h3>
        {products.length > 5 && (
          <input
            className="search"
            placeholder="Filtrer"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            aria-label="Filtrer les produits"
          />
        )}
        {products.length === 0 && <p className="muted">Aucun produit pour l’instant. Scanne ton premier article.</p>}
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

function normalize(s: string) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}
