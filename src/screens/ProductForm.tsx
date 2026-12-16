import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { cleanBarcode } from '../lib/barcode';
import { db } from '../lib/db';
import {
  checkCoherence,
  completeEnergy,
  emptyNutrients,
  formatNumber,
  inputToNV,
  NUTRIENT_KEYS,
  NUTRIENT_LABELS,
  NUTRIENT_UNITS,
  nvToInput,
  parseValue,
  type NutrientKey,
  type Nutrients,
} from '../lib/nutrients';
import { applyEdits, newId, type FoodState, type Product, type Unit } from '../lib/product';
import { showToast } from '../lib/undo';
import { back, go } from '../router';

/** Nouvelle fiche (produit introuvable) ou modification d'une fiche existante. */
export function ProductForm({
  id,
  code,
  notFound,
  addContext,
}: {
  id?: string;
  code?: string;
  notFound?: boolean;
  /** Venu de « Ajouter » : après l'enregistrement, on passe à la quantité (?d=…&m=…). */
  addContext?: string;
}) {
  const existing = useLiveQuery(async () => (id ? db.products.get(id) : undefined), [id], null);
  if (id && existing === null) return <div className="screen" />;
  if (id && !existing) return <div className="screen card">Fiche introuvable.</div>;
  return (
    <Form key={existing?.id ?? 'new'} existing={existing ?? undefined} code={code} notFound={notFound} addContext={addContext} />
  );
}

type Fields = Record<NutrientKey, string>;

function Form({
  existing,
  code,
  notFound,
  addContext,
}: {
  existing?: Product;
  code?: string;
  notFound?: boolean;
  addContext?: string;
}) {
  const [name, setName] = useState(existing?.name ?? '');
  const [brand, setBrand] = useState(existing?.brand ?? '');
  const [barcode, setBarcode] = useState(existing?.barcodes[0] ?? code ?? '');
  const [unit, setUnit] = useState<Unit>(existing?.unit ?? 'g');
  const [state, setState] = useState<FoodState | ''>(existing?.state ?? '');
  const [portionLabel, setPortionLabel] = useState('');
  const [portionQty, setPortionQty] = useState('');
  const [fields, setFields] = useState<Fields>(() => {
    const f = {} as Fields;
    for (const k of NUTRIENT_KEYS) {
      const nv = existing?.nutrients[k];
      // Les valeurs « converties » ne sont pas montrées : elles seront recalculées.
      f[k] = nv && nv.src !== 'calc' ? nvToInput(nv) : '';
    }
    return f;
  });

  const isEdit = !!existing;
  const editSource = existing && existing.origin !== 'label' ? 'user' : 'label';

  // Lecture des champs : null si un champ est illisible.
  const parsed: Nutrients | null = (() => {
    const n = emptyNutrients(editSource);
    for (const k of NUTRIENT_KEYS) {
      const nv = inputToNV(fields[k], editSource);
      if (!nv) return null;
      n[k] = nv;
    }
    return n;
  })();
  const invalid = NUTRIENT_KEYS.filter((k) => !inputToNV(fields[k], editSource));
  const preview = parsed ? completeEnergy(parsed) : null;
  const coherence = preview ? checkCoherence(preview) : null;
  const portionParsed = parseValue(portionQty);
  const portionOk = !portionLabel.trim() || (portionParsed.kind === 'number' && portionParsed.value > 0);
  const canSave = name.trim() !== '' && parsed !== null && portionOk;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!canSave || !parsed) return;
    const now = Date.now();
    const cleaned = cleanBarcode(barcode);
    const portions = [...(existing?.portions ?? [])];
    if (portionLabel.trim() && portionParsed.kind === 'number') {
      portions.push({ id: newId(), label: portionLabel.trim(), qty: portionParsed.value, src: editSource });
    }
    const nutrients = existing ? applyEdits(existing.nutrients, parsed, editSource) : completeEnergy(parsed);
    const product: Product = {
      ...(existing ?? {
        id: `u:${newId()}`,
        origin: 'label' as const,
        createdAt: now,
        barcodes: [],
      }),
      name: name.trim(),
      brand: brand.trim() || undefined,
      barcodes: [...new Set([...(cleaned ? [cleaned] : []), ...(existing?.barcodes ?? [])])],
      unit,
      state: state || undefined,
      nutrients,
      portions,
      updatedAt: now,
    };
    await db.products.put(product);
    if (existing) {
      const before = existing;
      showToast('Fiche modifiée', () => db.products.put(before).then(() => undefined));
      back();
    } else if (addContext) {
      go(`/ajout/${encodeURIComponent(product.id)}?${addContext}`, true);
    } else {
      go(`/p/${encodeURIComponent(product.id)}`, true);
    }
  }

  const set = (k: NutrientKey) => (e: React.ChangeEvent<HTMLInputElement>) => setFields({ ...fields, [k]: e.target.value });

  return (
    <div className="screen">
      <header className="bar">
        <button className="link" onClick={() => back()}>
          ‹ Annuler
        </button>
        <h1>{isEdit ? 'Modifier' : 'Nouveau produit'}</h1>
        <span />
      </header>

      {notFound && (
        <p className="card note">
          Produit introuvable sur Open Food Facts. Recopie l’étiquette : la fiche sera gardée pour la prochaine fois.
        </p>
      )}

      <form onSubmit={save}>
        <section className="card">
          <label className="field">
            <span>Nom *</span>
            <input value={name} onChange={(e) => setName(e.target.value)} autoFocus={!isEdit} />
          </label>
          <label className="field">
            <span>Marque</span>
            <input value={brand} onChange={(e) => setBrand(e.target.value)} />
          </label>
          <label className="field">
            <span>Code-barres</span>
            <input inputMode="numeric" value={barcode} onChange={(e) => setBarcode(e.target.value)} />
          </label>
          <div className="row">
            <label className="field">
              <span>Valeurs pour 100</span>
              <select value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>
                <option value="g">g</option>
                <option value="ml">ml</option>
              </select>
            </label>
            <label className="field">
              <span>État</span>
              <select value={state} onChange={(e) => setState(e.target.value as FoodState | '')}>
                <option value="">Non précisé</option>
                <option value="cru">Cru</option>
                <option value="cuit">Cuit</option>
              </select>
            </label>
          </div>
        </section>

        <section className="card">
          <h3>Pour 100 {unit}</h3>
          <p className="muted small">
            Laisse vide ce qui n’est pas sur l’étiquette : ce sera « inconnue », pas 0. Tu peux taper « traces » ou « &lt; 0,5 ».
          </p>
          <div className="grid2">
            {NUTRIENT_KEYS.map((k) => (
              <label key={k} className={`field ${invalid.includes(k) ? 'invalid' : ''}`}>
                <span>
                  {NUTRIENT_LABELS[k]}
                  {k.startsWith('energy') ? '' : ` (${NUTRIENT_UNITS[k]})`}
                </span>
                <input
                  inputMode="decimal"
                  value={fields[k]}
                  onChange={set(k)}
                  placeholder={energyPlaceholder(k, preview)}
                />
              </label>
            ))}
          </div>
          {invalid.length > 0 && <p className="note">Valeur non reconnue : {invalid.map((k) => NUTRIENT_LABELS[k]).join(', ')}.</p>}
          {coherence?.status === 'warning' && (
            <div className="notice">
              {coherence.messages.map((m) => (
                <p key={m}>{m}</p>
              ))}
              <p className="small">Vérifie l’étiquette. Tu peux enregistrer quand même.</p>
            </div>
          )}
        </section>

        <section className="card">
          <h3>Ajouter une portion (facultatif)</h3>
          <div className="row">
            <input placeholder="1 yaourt" value={portionLabel} onChange={(e) => setPortionLabel(e.target.value)} aria-label="Nom de la portion" />
            <input
              className="qty"
              inputMode="decimal"
              placeholder={unit}
              value={portionQty}
              onChange={(e) => setPortionQty(e.target.value)}
              aria-label={`Quantité en ${unit}`}
            />
          </div>
        </section>

        <div className="card">
          <button className="btn primary" type="submit" disabled={!canSave}>
            Enregistrer
          </button>
        </div>
      </form>
    </div>
  );
}

function energyPlaceholder(k: NutrientKey, preview: Nutrients | null): string {
  if (!preview) return '';
  if (k === 'energyKcal' && preview.energyKcal.src === 'calc' && preview.energyKcal.v !== null)
    return `≈ ${formatNumber(preview.energyKcal.v, 0)} (converti)`;
  if (k === 'energyKj' && preview.energyKj.src === 'calc' && preview.energyKj.v !== null)
    return `≈ ${formatNumber(preview.energyKj.v, 0)} (converti)`;
  return '';
}
