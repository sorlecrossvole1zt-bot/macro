import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../lib/db';
import {
  checkCoherence,
  formatNV,
  formatQty,
  NUTRIENT_KEYS,
  NUTRIENT_LABELS,
  parseValue,
  scaleNutrients,
  SOURCE_LABELS,
  type NutrientKey,
  type Source,
} from '../lib/nutrients';
import { CIQUAL_CREDIT, CIQUAL_URL } from '../lib/ciqual';
import { fetchOffProduct, offProductUrl } from '../lib/off';
import { mergeOffRefresh, newId, type Product } from '../lib/product';
import { showToast } from '../lib/undo';
import { back, go } from '../router';

const MAIN: NutrientKey[] = ['energyKcal', 'proteins', 'carbohydrates', 'fat'];

export function ProductScreen({ id }: { id: string }) {
  const product = useLiveQuery(() => db.products.get(id), [id], null);
  if (product === null) return <div className="screen" />;
  if (!product)
    return (
      <div className="screen">
        <header className="bar">
          <button className="link" onClick={() => go('/aliments', true)}>
            ‹ Aliments
          </button>
          <h1>Produit</h1>
          <span />
        </header>
        <div className="card">Ce produit n’existe plus.</div>
      </div>
    );
  return <ProductView product={product} />;
}

function ProductView({ product }: { product: Product }) {
  const coherence = checkCoherence(product.nutrients);
  const mainSource: Source = product.origin === 'off' ? 'off' : product.origin === 'ciqual' ? 'ciqual' : 'label';
  const u = product.unit;
  const offCode = product.origin === 'off' ? product.id.slice(4) : undefined;
  const [refreshMsg, setRefreshMsg] = useState<string | null>(null);

  async function update(patch: Partial<Product>, message?: string) {
    const before = product;
    await db.products.put({ ...product, ...patch, updatedAt: Date.now() });
    if (message) showToast(message, () => db.products.put(before).then(() => undefined));
  }

  async function remove() {
    const before = product;
    await db.products.delete(product.id);
    go('/aliments', true);
    showToast(`« ${before.name} » supprimé`, () => db.products.put(before).then(() => undefined));
  }

  async function refresh() {
    if (!offCode) return;
    setRefreshMsg('Mise à jour…');
    const r = await fetchOffProduct(offCode);
    if (r.status !== 'found') {
      setRefreshMsg(
        r.status === 'not_found'
          ? 'Ce produit n’est plus sur Open Food Facts.'
          : r.status === 'rate_limited'
            ? 'Trop de requêtes, réessaie dans une minute.'
            : 'Impossible de joindre Open Food Facts.',
      );
      return;
    }
    const fresh = r.product;
    await update(
      {
        name: product.name,
        brand: product.brand ?? fresh.brand,
        imageUrl: fresh.imageUrl,
        nutrients: mergeOffRefresh(product.nutrients, fresh.nutrients),
        offNutrients: fresh.nutrients,
        portions: [...fresh.portions, ...product.portions.filter((p) => p.src !== 'off')],
        barcodes: [...new Set([...product.barcodes, ...fresh.barcodes])],
        offFetchedAt: Date.now(),
      },
      'Fiche mise à jour depuis Open Food Facts (tes corrections sont gardées)',
    );
    setRefreshMsg(null);
  }

  return (
    <div className="screen">
      <header className="bar">
        <button className="link" onClick={() => back()}>
          ‹ Retour
        </button>
        <h1>Fiche produit</h1>
        <button
          className="link"
          aria-label={product.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
          onClick={() => update({ favorite: !product.favorite })}
        >
          {product.favorite ? '★' : '☆'}
        </button>
      </header>

      <section className="card product-head">
        {product.imageUrl && navigator.onLine && <img src={product.imageUrl} alt="" loading="lazy" />}
        <div>
          <h2>{product.name}</h2>
          {product.brand && <p className="muted">{product.brand}</p>}
          <div className="badges">
            <span className="badge">{originLabel(product)}</span>
            {product.state && <span className="badge strong">{product.state}</span>}
            <span className="badge">pour 100 {u}</span>
          </div>
        </div>
      </section>

      <button className="btn primary big" onClick={() => go(`/ajout/${encodeURIComponent(product.id)}`)}>
        Ajouter au journal
      </button>

      <section className="card">
        <label className="field inline">
          <span>État</span>
          <select
            value={product.state ?? ''}
            onChange={(e) => update({ state: (e.target.value || undefined) as Product['state'] })}
          >
            <option value="">Non précisé</option>
            <option value="cru">Cru (poids avant cuisson)</option>
            <option value="cuit">Cuit (poids après cuisson)</option>
          </select>
        </label>
      </section>

      {coherence.status === 'warning' && (
        <section className="card notice" role="note">
          <strong>Fiche à vérifier</strong>
          {coherence.messages.map((m) => (
            <p key={m}>{m}</p>
          ))}
          <button className="btn" onClick={() => go(`/p/${encodeURIComponent(product.id)}/modifier`)}>
            Corriger avec l’étiquette
          </button>
        </section>
      )}

      <section className="card">
        <h3>Pour 100 {u}</h3>
        <p className="muted small">Source : {SOURCE_LABELS[mainSource]}, sauf mention sous la valeur.</p>
        <table className="nutri">
          <tbody>
            {NUTRIENT_KEYS.map((k) => {
              const nv = product.nutrients[k];
              return (
                <tr key={k} className={k === 'sugars' || k === 'saturatedFat' ? 'sub' : ''}>
                  <th scope="row">{NUTRIENT_LABELS[k]}</th>
                  <td className={nv.v === null ? 'unknown' : ''}>
                    {formatNV(k, nv)}
                    {nv.src !== mainSource && <span className="src block">{SOURCE_LABELS[nv.src]}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {coherence.status === 'unknown' && (
          <p className="muted small">Contrôle des calories impossible : une valeur principale est inconnue.</p>
        )}
      </section>

      <QuantityCalc product={product} onUse={(lastQty) => update({ lastQty })} />

      <Portions product={product} update={update} />

      <section className="card stack">
        <button className="btn" onClick={() => go(`/p/${encodeURIComponent(product.id)}/modifier`)}>
          Modifier la fiche
        </button>
        {offCode && (
          <button className="btn" onClick={refresh}>
            Actualiser depuis Open Food Facts
          </button>
        )}
        {refreshMsg && <p className="muted">{refreshMsg}</p>}
        <button className="btn quiet" onClick={remove}>
          Supprimer la fiche
        </button>
      </section>

      {offCode && (
        <p className="attribution">
          Données :{' '}
          <a href={offProductUrl(offCode)} target="_blank" rel="noreferrer">
            Open Food Facts
          </a>{' '}
          (licence ODbL), contributeurs bénévoles. Peut contenir des erreurs : compare avec l’étiquette.
        </p>
      )}
      {product.origin === 'ciqual' && (
        <p className="attribution">
          Données :{' '}
          <a href={CIQUAL_URL} target="_blank" rel="noreferrer">
            {CIQUAL_CREDIT}
          </a>{' '}
          (Licence Ouverte Etalab 2.0). Valeurs moyennes pour 100 g, protéines N × 6,25.
        </p>
      )}
    </div>
  );
}

function originLabel(p: Product): string {
  if (p.origin === 'off') return 'Open Food Facts';
  if (p.origin === 'ciqual') return 'Ciqual';
  return 'Ma fiche (étiquette)';
}

/** Calcule les valeurs pour une quantité en g/ml ou en portions. */
function QuantityCalc({ product, onUse }: { product: Product; onUse: (q: NonNullable<Product['lastQty']>) => void }) {
  const last = product.lastQty;
  const [portionId, setPortionId] = useState<string>(last?.portionId ?? '');
  const [amount, setAmount] = useState<string>(last ? String(last.amount).replace('.', ',') : '100');
  const portion = product.portions.find((p) => p.id === portionId);
  const parsed = parseValue(amount);
  const count = parsed.kind === 'number' ? parsed.value : null;
  const qty = count === null ? null : portion ? count * portion.qty : count;
  const values = qty === null ? null : scaleNutrients(product.nutrients, qty);

  return (
    <section className="card">
      <h3>Pour une quantité</h3>
      <div className="row">
        <input
          className="qty"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          onBlur={() => count !== null && onUse({ amount: count, portionId: portion?.id })}
          aria-label="Quantité"
        />
        <select
          value={portionId}
          onChange={(e) => {
            setPortionId(e.target.value);
            setAmount(e.target.value ? '1' : '100');
          }}
          aria-label="Unité"
        >
          <option value="">{product.unit}</option>
          {product.portions.map((p) => (
            <option key={p.id} value={p.id}>
              × {p.label} ({p.qty} {product.unit})
            </option>
          ))}
        </select>
      </div>
      {values && qty !== null && (
        <>
          <p className="muted small">
            = {Math.round(qty * 10) / 10} {product.unit}
          </p>
          <div className="macros">
            {MAIN.map((k) => (
              <div key={k}>
                <span className="muted small">{k === 'energyKcal' ? 'Calories' : NUTRIENT_LABELS[k]}</span>
                <strong className={values[k].v === null ? 'unknown' : ''}>{formatQty(k, values[k])}</strong>
              </div>
            ))}
          </div>
          <p className="muted small">
            soit {formatQty('energyKj', values.energyKj)} · fibres {formatQty('fiber', values.fiber)}
          </p>
        </>
      )}
      {parsed.kind === 'invalid' && <p className="note">Quantité non reconnue.</p>}
    </section>
  );
}

function Portions({
  product,
  update,
}: {
  product: Product;
  update: (patch: Partial<Product>, message?: string) => Promise<void>;
}) {
  const [label, setLabel] = useState('');
  const [qty, setQty] = useState('');
  const p = parseValue(qty);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim() || p.kind !== 'number' || p.value <= 0) return;
    await update({
      portions: [...product.portions, { id: newId(), label: label.trim(), qty: p.value, src: 'user' }],
    });
    setLabel('');
    setQty('');
  }

  return (
    <section className="card">
      <h3>Portions</h3>
      {product.portions.length === 0 && <p className="muted small">Aucune portion. Ex. « 1 yaourt » = 125 g.</p>}
      <ul className="list">
        {product.portions.map((po) => (
          <li key={po.id}>
            <span>
              {po.label} = {po.qty} {product.unit} <span className="src">{SOURCE_LABELS[po.src]}</span>
            </span>
            <button
              className="link"
              onClick={() =>
                update({ portions: product.portions.filter((x) => x.id !== po.id) }, `Portion « ${po.label} » supprimée`)
              }
            >
              Supprimer
            </button>
          </li>
        ))}
      </ul>
      <form className="row" onSubmit={add}>
        <input placeholder="1 yaourt" value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Nom de la portion" />
        <input
          className="qty"
          inputMode="decimal"
          placeholder={product.unit}
          value={qty}
          onChange={(e) => setQty(e.target.value)}
          aria-label={`Quantité en ${product.unit}`}
        />
        <button className="btn" type="submit" disabled={!label.trim() || p.kind !== 'number' || p.value <= 0}>
          Ajouter
        </button>
      </form>
    </section>
  );
}
