import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { MacroTiles, MealPicker } from '../components/ui';
import { db } from '../lib/db';
import {
  dayLabel,
  entryFromProduct,
  entryValues,
  formatAmount,
  isISODate,
  MEAL_LABELS,
  readContext,
  todayISO,
  type Entry,
  type Meal,
} from '../lib/journal';
import { checkCoherence, formatNumber, formatQty, parseValue, SOURCE_LABELS, type Nutrients } from '../lib/nutrients';
import type { Portion, Product } from '../lib/product';
import { showToast } from '../lib/undo';
import { back, go } from '../router';

/** Ajout d'un aliment au journal (quantité, repas), ou modification d'une entrée existante. */
export function EntryScreen({ productId, entryId, params }: { productId?: string; entryId?: string; params: URLSearchParams }) {
  const data = useLiveQuery(
    async () => {
      const entry = entryId ? await db.entries.get(entryId) : undefined;
      const pid = productId ?? entry?.productId;
      const product = pid ? await db.products.get(pid) : undefined;
      return { entry, product };
    },
    [productId, entryId],
    null,
  );
  if (data === null) return <div className="screen" />;
  if ((entryId && !data.entry) || (!entryId && !data.product))
    return (
      <div className="screen">
        <header className="bar">
          <button className="link" onClick={() => go('/', true)}>
            ‹ Journal
          </button>
          <h1>Introuvable</h1>
          <span />
        </header>
        <p className="card">Cet élément n’existe plus.</p>
      </div>
    );
  return (
    <EntryForm
      key={data.entry?.id ?? data.product!.id}
      entry={data.entry}
      product={data.product}
      params={params}
    />
  );
}

function EntryForm({ entry, product, params }: { entry?: Entry; product?: Product; params: URLSearchParams }) {
  const ctx = readContext(params);
  const isEdit = !!entry;
  const [useCurrent, setUseCurrent] = useState(false);
  const per100: Nutrients = (entry && !useCurrent ? entry.per100 : product?.nutrients) ?? entry!.per100!;
  const unit = (useCurrent ? product?.unit : entry?.unit) ?? product!.unit;
  const name = entry?.name ?? product!.name;

  // Portions : celles de la fiche, plus celle de l'entrée si elle a disparu de la fiche.
  const portions: Pick<Portion, 'id' | 'label' | 'qty'>[] = [...(product?.portions ?? [])];
  if (entry?.portion && !portions.some((p) => p.id === entry.portion!.id)) portions.push(entry.portion);

  const initial = entry
    ? { amount: entry.amount, portionId: entry.portion?.id ?? '' }
    : product?.lastQty && (!product.lastQty.portionId || portions.some((p) => p.id === product.lastQty!.portionId))
      ? { amount: product.lastQty.amount, portionId: product.lastQty.portionId ?? '' }
      : { amount: 100, portionId: '' };

  const [amount, setAmount] = useState(formatNumber(initial.amount, 2));
  const [portionId, setPortionId] = useState(initial.portionId);
  const [meal, setMeal] = useState<Meal>(entry?.meal ?? ctx.meal);
  const [date, setDate] = useState(entry?.date ?? ctx.date);

  const portion = portions.find((p) => p.id === portionId);
  const parsed = parseValue(amount);
  const count = parsed.kind === 'number' && parsed.value > 0 ? parsed.value : null;
  const draft: Entry | null =
    count === null
      ? null
      : {
          ...(entry ?? entryFromProduct(product!, count, undefined, date, meal)),
          amount: count,
          portion,
          unit,
          per100,
        };
  const values = draft ? entryValues(draft) : null;
  const coherence = checkCoherence(per100);
  const changed = !!entry && !!product && !!entry.per100 && JSON.stringify(entry.per100) !== JSON.stringify(product.nutrients);
  const backTo = (d: string) => go(d === todayISO() ? '/' : `/?d=${d}`, true);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || count === null) return;
    const now = Date.now();
    if (entry) {
      const before = entry;
      const updated: Entry = {
        ...draft,
        meal,
        date,
        updatedAt: now,
        ...(useCurrent && product ? { name: product.name, brand: product.brand, state: product.state, per100: structuredClone(product.nutrients) } : {}),
      };
      await db.entries.put(updated);
      if (product) await db.products.update(product.id, { lastQty: { amount: count, portionId: portion?.id } });
      showToast('Entrée modifiée', () => db.entries.put(before).then(() => undefined));
      backTo(date);
    } else {
      const full = product!.portions.find((p) => p.id === portionId);
      const created = entryFromProduct(product!, count, full, date, meal, now);
      await db.entries.add(created);
      await db.products.update(product!.id, { lastQty: { amount: count, portionId: full?.id }, lastUsedAt: now });
      backTo(date);
      showToast(`${created.name} : ${formatAmount(created)} → ${MEAL_LABELS[meal].toLowerCase()}`, () =>
        db.entries.delete(created.id),
      );
    }
  }

  async function remove() {
    if (!entry) return;
    const before = entry;
    await db.entries.delete(entry.id);
    backTo(entry.date);
    showToast(`« ${before.name} » retiré`, () => db.entries.add(before).then(() => undefined));
  }

  return (
    <div className="screen">
      <header className="bar">
        <button className="link" onClick={() => back()}>
          ‹ Retour
        </button>
        <h1>{isEdit ? 'Modifier' : 'Quantité'}</h1>
        <span />
      </header>

      <section className="card">
        <h2>{name}</h2>
        <div className="badges">
          {(entry?.state ?? product?.state) && <span className="badge strong">{entry?.state ?? product?.state}</span>}
          <span className="badge">{SOURCE_LABELS[per100.energyKcal.src === 'calc' ? per100.energyKj.src : per100.energyKcal.src]}</span>
          {product && (
            <button className="link small" onClick={() => go(`/p/${encodeURIComponent(product.id)}`)}>
              Voir la fiche
            </button>
          )}
        </div>
        {(entry?.state ?? product?.state) === 'cru' && <p className="muted small">Valeurs pour le poids cru : pèse avant cuisson.</p>}
        {(entry?.state ?? product?.state) === 'cuit' && <p className="muted small">Valeurs pour le poids cuit : pèse après cuisson.</p>}
      </section>

      {coherence.status === 'warning' && (
        <section className="card notice" role="note">
          <strong>Fiche à vérifier</strong>
          {coherence.messages.map((m) => (
            <p key={m} className="small">
              {m}
            </p>
          ))}
        </section>
      )}

      {changed && (
        <section className="card notice" role="note">
          <p className="small">
            {useCurrent
              ? 'Les valeurs actuelles de la fiche seront utilisées pour cette entrée.'
              : 'La fiche a été modifiée depuis l’ajout. Cette entrée garde les valeurs d’origine.'}
          </p>
          <button className="btn" onClick={() => setUseCurrent(!useCurrent)}>
            {useCurrent ? 'Garder les valeurs d’origine' : 'Utiliser les valeurs actuelles'}
          </button>
        </section>
      )}

      <form onSubmit={save}>
        <section className="card">
          <h3>Quantité</h3>
          <div className="row">
            <input
              className="qty big-input"
              inputMode="decimal"
              value={amount}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setAmount(e.target.value)}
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
              <option value="">{unit}</option>
              {portions.map((p) => (
                <option key={p.id} value={p.id}>
                  × {p.label} ({formatNumber(p.qty, 1)} {unit})
                </option>
              ))}
            </select>
          </div>
          {parsed.kind === 'invalid' && <p className="note">Quantité non reconnue.</p>}
          {draft && values && (
            <>
              {portion && <p className="muted small">= {formatAmount(draft)}</p>}
              <MacroTiles values={values} />
              <p className="muted small">soit {formatQty('energyKj', values.energyKj)}</p>
            </>
          )}
          {!product?.portions.length && !isEdit && product && (
            <p className="muted small">Astuce : ajoute une portion (« 1 pot = 125 g ») sur la fiche pour aller plus vite.</p>
          )}
        </section>

        <section className="card">
          <h3>Repas</h3>
          <MealPicker value={meal} onChange={setMeal} />
          <label className="field inline date-field">
            <span>Jour</span>
            <input type="date" value={date} onChange={(e) => isISODate(e.target.value) && setDate(e.target.value)} />
          </label>
          <p className="muted small">{dayLabel(date)}</p>
        </section>

        <div className="stack">
          <button className="btn primary big" type="submit" disabled={!draft}>
            {isEdit ? 'Enregistrer' : 'Ajouter au journal'}
          </button>
          {isEdit && (
            <button className="btn quiet" type="button" onClick={remove}>
              Retirer du journal
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
