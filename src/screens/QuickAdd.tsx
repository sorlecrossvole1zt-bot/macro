import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { MealPicker } from '../components/ui';
import { db } from '../lib/db';
import { dayLabel, isISODate, MEAL_LABELS, readContext, todayISO, type Entry, type Meal } from '../lib/journal';
import { quickTotals, quickMacroKcal } from '../lib/quick';
import { formatNumber, kjToKcal, nvToInput, parseValue } from '../lib/nutrients';
import { newId } from '../lib/product';
import { showToast } from '../lib/undo';
import { back, go } from '../router';

/** Repas pris dehors : valeurs estimées pour le plat entier, marquées « estimé ». */
export function QuickAdd({ params }: { params: URLSearchParams }) {
  const id = params.get('e');
  const entry = useLiveQuery(async () => (id ? db.entries.get(id) : undefined), [id], null);
  if (id && entry === null) return <div className="screen" />;
  if (id && !entry) return <p className="screen card">Cette entrée n’existe plus.</p>;
  return <QuickForm key={entry?.id ?? 'new'} entry={entry ?? undefined} params={params} />;
}

type Field = 'energy' | 'proteins' | 'carbohydrates' | 'fat';

function QuickForm({ entry, params }: { entry?: Entry; params: URLSearchParams }) {
  const ctx = readContext(params);
  const t = entry?.totals;
  const [name, setName] = useState(entry?.name ?? '');
  // Si l'énergie avait été saisie en kJ, on la remontre en kJ.
  const enteredKj = !!t && t.energyKcal.src === 'calc' && t.energyKj.v !== null;
  const [energyUnit, setEnergyUnit] = useState<'kcal' | 'kJ'>(enteredKj ? 'kJ' : 'kcal');
  const [f, setF] = useState<Record<Field, string>>({
    energy: t ? nvToInput(enteredKj ? t.energyKj : t.energyKcal) : '',
    proteins: t ? nvToInput(t.proteins) : '',
    carbohydrates: t ? nvToInput(t.carbohydrates) : '',
    fat: t ? nvToInput(t.fat) : '',
  });
  const [meal, setMeal] = useState<Meal>(entry?.meal ?? ctx.meal);
  const [date, setDate] = useState(entry?.date ?? ctx.date);

  const num = (k: Field): number | null | 'invalid' => {
    const p = parseValue(f[k]);
    if (p.kind === 'empty') return null;
    return p.kind === 'number' ? p.value : 'invalid';
  };
  const values = { energy: num('energy'), proteins: num('proteins'), carbohydrates: num('carbohydrates'), fat: num('fat') };
  const invalid = Object.values(values).includes('invalid');
  const clean = invalid ? null : (values as Record<Field, number | null>);
  const fromMacros = clean ? quickMacroKcal(clean.proteins, clean.carbohydrates, clean.fat) : null;
  const kcal = clean?.energy == null ? null : energyUnit === 'kJ' ? kjToKcal(clean.energy) : clean.energy;
  const mismatch = kcal !== null && fromMacros !== null && Math.abs(kcal - fromMacros) > Math.max(30, 0.15 * Math.max(kcal, fromMacros));
  const canSave = name.trim() !== '' && clean !== null && Object.values(clean).some((v) => v !== null);
  const set = (k: Field) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const backTo = (d: string) => go(d === todayISO() ? '/' : `/?d=${d}`, true);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!canSave || !clean) return;
    const now = Date.now();
    const totals = quickTotals({ ...clean, energyUnit });
    const next: Entry = {
      ...(entry ?? { id: newId(), createdAt: now, unit: 'g' as const, amount: 1 }),
      name: name.trim(),
      date,
      meal,
      updatedAt: now,
      totals,
      estimated: true,
    };
    await db.entries.put(next);
    backTo(date);
    if (entry) {
      const before = entry;
      showToast('Entrée modifiée', () => db.entries.put(before).then(() => undefined));
    } else showToast(`${next.name} (estimé) → ${MEAL_LABELS[meal].toLowerCase()}`, () => db.entries.delete(next.id));
  }

  async function remove() {
    if (!entry) return;
    const before = entry;
    await db.entries.delete(entry.id);
    backTo(entry.date);
    showToast(`« ${before.name} » retiré`, () => db.entries.add(before).then(() => undefined));
  }

  const input = (k: Field, label: string, unit: string) => (
    <label className={`field ${values[k] === 'invalid' ? 'invalid' : ''}`}>
      <span>
        {label} ({unit})
      </span>
      <input inputMode="decimal" value={f[k]} onChange={set(k)} placeholder="inconnu" />
    </label>
  );

  return (
    <div className="screen">
      <header className="bar">
        <button className="link" onClick={() => back()}>
          ‹ Retour
        </button>
        <h1>Repas dehors</h1>
        <span />
      </header>

      <p className="card note">
        Estime le plat entier au mieux (carte du restaurant, plat similaire). L’entrée sera marquée « estimé ». Laisse vide
        ce que tu ne sais pas.
      </p>

      <form onSubmit={save}>
        <section className="card">
          <label className="field">
            <span>Plat</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Burger frites" autoFocus={!entry} />
          </label>
          <div className="row">
            <label className={`field ${values.energy === 'invalid' ? 'invalid' : ''}`}>
              <span>Énergie</span>
              <input inputMode="decimal" value={f.energy} onChange={set('energy')} placeholder="inconnue" />
            </label>
            <label className="field" style={{ flex: '0 0 96px' }}>
              <span>Unité</span>
              <select value={energyUnit} onChange={(e) => setEnergyUnit(e.target.value as 'kcal' | 'kJ')}>
                <option value="kcal">kcal</option>
                <option value="kJ">kJ</option>
              </select>
            </label>
          </div>
          {energyUnit === 'kJ' && kcal !== null && <p className="muted small">= {formatNumber(kcal, 0)} kcal</p>}
          <div className="grid2">
            {input('proteins', 'Protéines', 'g')}
            {input('carbohydrates', 'Glucides', 'g')}
            {input('fat', 'Lipides', 'g')}
          </div>
          {fromMacros !== null && clean?.energy == null && (
            <div className="notice">
              <p className="small">D’après tes macros : environ {formatNumber(fromMacros, 0)} kcal.</p>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setEnergyUnit('kcal');
                  setF({ ...f, energy: String(Math.round(fromMacros)) });
                }}
              >
                Utiliser {formatNumber(fromMacros, 0)} kcal
              </button>
            </div>
          )}
          {mismatch && (
            <p className="notice small">
              Tes macros donnent environ {formatNumber(fromMacros!, 0)} kcal, pas {formatNumber(kcal!, 0)}. Tu peux
              enregistrer quand même.
            </p>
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
          <button className="btn primary big" type="submit" disabled={!canSave}>
            {entry ? 'Enregistrer' : 'Ajouter (estimé)'}
          </button>
          {entry && (
            <button className="btn quiet" type="button" onClick={remove}>
              Retirer du journal
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
