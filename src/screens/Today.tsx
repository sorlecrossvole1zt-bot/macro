import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Bar, formatSum, MealPicker, Sheet, shortMacros } from '../components/ui';
import { db, getGoals } from '../lib/db';
import { computeTargets, rangeStatus, type Goals, type Range } from '../lib/goals';
import {
  addDays,
  contextQuery,
  copyEntries,
  dayLabel,
  defaultMeal,
  entryValues,
  estimatedKcal,
  formatAmount,
  isISODate,
  MEAL_LABELS,
  MEALS,
  todayISO,
  totalsOf,
  type Entry,
  type Meal,
  type Totals,
} from '../lib/journal';
import { formatNumber, formatQty } from '../lib/nutrients';
import { showToast } from '../lib/undo';
import { go } from '../router';

export function Today({ params }: { params: URLSearchParams }) {
  const today = todayISO();
  const d = params.get('d');
  const date = isISODate(d) ? d : today;

  const entries = useLiveQuery(() => db.entries.where('date').equals(date).sortBy('createdAt'), [date], null);
  const goals = useLiveQuery(() => getGoals(), [], null);
  const onboarded = useLiveQuery(() => db.meta.get('onboarded'), [], null);
  const day = useLiveQuery(() => db.days.get(date), [date], null);
  const [menu, setMenu] = useState<Meal | null>(null);
  const [copy, setCopy] = useState<{ meal?: Meal } | null>(null);

  // Premier lancement : on règle les objectifs.
  useEffect(() => {
    if (goals === undefined && onboarded === undefined) go('/objectifs?premier=1', true);
  }, [goals, onboarded]);

  if (entries === null || goals === null) return <div className="screen" />;

  const totals = totalsOf(entries);
  const setDate = (iso: string) => go(iso === today ? '/' : `/?d=${iso}`, true);
  const addTo = (meal: Meal) => go(`/ajouter?${contextQuery({ date, meal })}`);

  async function clearMeal(meal: Meal) {
    const removed = entries!.filter((e) => e.meal === meal);
    await db.entries.bulkDelete(removed.map((e) => e.id));
    setMenu(null);
    showToast(`${MEAL_LABELS[meal]} vidé`, () => db.entries.bulkPut(removed).then(() => undefined));
  }

  async function toggleIncomplete(incomplete: boolean) {
    await db.days.put({ date, incomplete });
  }

  return (
    <div className="screen">
      <header className="bar">
        <button className="link" aria-label="Jour précédent" onClick={() => setDate(addDays(date, -1))}>
          ‹ Veille
        </button>
        <label className="date-title">
          <h1>{dayLabel(date, today)}</h1>
          <input
            type="date"
            aria-label="Choisir un jour"
            value={date}
            onChange={(e) => isISODate(e.target.value) && setDate(e.target.value)}
          />
        </label>
        <button className="link" aria-label="Jour suivant" onClick={() => setDate(addDays(date, 1))}>
          Lendemain ›
        </button>
      </header>

      {date !== today && (
        <button className="btn quiet slim" onClick={() => setDate(today)}>
          Revenir à aujourd’hui
        </button>
      )}

      <Summary totals={totals} goals={goals} entries={entries} />

      {MEALS.map((meal) => {
        const list = entries.filter((e) => e.meal === meal);
        const t = totalsOf(list);
        return (
          <section key={meal} className="card meal">
            <div className="meal-head">
              <h3>{MEAL_LABELS[meal]}</h3>
              <span className="muted small">{list.length > 0 && `${formatSum(t.energyKcal)} kcal`}</span>
              {list.length > 0 && (
                <button className="link" aria-label={`Actions pour ${MEAL_LABELS[meal]}`} onClick={() => setMenu(meal)}>
                  ···
                </button>
              )}
            </div>
            {list.length > 0 && (
              <ul className="list">
                {list.map((e) => (
                  <EntryRow key={e.id} entry={e} />
                ))}
              </ul>
            )}
            <button className="btn add" onClick={() => addTo(meal)}>
              + Ajouter
            </button>
          </section>
        );
      })}

      {entries.length > 0 && (
        <section className="card stack">
          <button className="btn" onClick={() => setCopy({})}>
            Copier la journée vers…
          </button>
          <label className="check">
            <input
              type="checkbox"
              checked={!!day?.incomplete}
              onChange={(e) => toggleIncomplete(e.target.checked)}
            />
            <span>
              Journée incomplète
              <br />
              <span className="muted small">Oublis, repas non notés : elle sera exclue des moyennes.</span>
            </span>
          </label>
        </section>
      )}

      {menu && (
        <Sheet title={MEAL_LABELS[menu]} onClose={() => setMenu(null)}>
          <div className="stack">
            <button
              className="btn"
              onClick={() => {
                setCopy({ meal: menu });
                setMenu(null);
              }}
            >
              Copier ce repas vers…
            </button>
            <button className="btn quiet" onClick={() => clearMeal(menu)}>
              Vider ce repas
            </button>
          </div>
        </Sheet>
      )}

      {copy && (
        <CopySheet
          from={date}
          meal={copy.meal}
          entries={copy.meal ? entries.filter((e) => e.meal === copy.meal) : entries}
          onClose={() => setCopy(null)}
        />
      )}
    </div>
  );
}

function EntryRow({ entry }: { entry: Entry }) {
  const v = entryValues(entry);
  const edit = () => go(entry.totals ? `/rapide?e=${entry.id}` : `/entree/${entry.id}`);
  return (
    <li>
      <button className="item" onClick={edit}>
        <span>
          {entry.name}
          {entry.state && <span className="badge strong">{entry.state}</span>}
          {entry.estimated && <span className="badge">estimé</span>}
          <br />
          <span className="muted small">{entry.totals ? 'Repas dehors' : formatAmount(entry)}</span>
        </span>
        <span className="right">
          <span className={v.energyKcal.v === null ? 'unknown' : ''}>{formatQty('energyKcal', v.energyKcal)}</span>
          <br />
          <span className="muted small">{shortMacros(v)}</span>
        </span>
      </button>
    </li>
  );
}

function Summary({ totals, goals, entries }: { totals: Totals; goals: Goals | undefined; entries: Entry[] }) {
  const t = goals ? computeTargets(goals) : null;
  const kcal = totals.energyKcal;
  const unknownKcal = kcal.unknown;
  const estimated = estimatedKcal(entries);
  // Si une valeur est inconnue, le total est un minimum : le reste est donc un maximum.
  const partial = (key: 'energyKcal' | 'proteins' | 'carbohydrates' | 'fat') =>
    totals[key].unknown > 0 || totals[key].min;

  return (
    <section className="card summary">
      <div className="kcal-line">
        <strong className="big">{formatSum(kcal)}</strong> <span>kcal</span>
        {t && (
          <span className="muted small">
            {' '}
            · objectif {t.kcal[0]}–{t.kcal[1]}
          </span>
        )}
      </div>
      {t && (
        <>
          <Bar value={kcal.v} min={t.kcal[0]} max={t.kcal[1]} />
          <p className="remaining">{rangeText(kcal.v, t.kcal, 'kcal', partial('energyKcal'))}</p>
        </>
      )}

      <div className="macro-rows">
        <MacroRow label="Protéines" value={totals.proteins.v} partial={partial('proteins')} range={t ? [t.proteins, Infinity] : null} />
        <MacroRow label="Glucides" value={totals.carbohydrates.v} partial={partial('carbohydrates')} range={t ? t.carbs : null} />
        <MacroRow label="Lipides" value={totals.fat.v} partial={partial('fat')} range={t ? [t.fat, t.fat] : null} />
      </div>

      {unknownKcal > 0 && (
        <p className="muted small">
          {unknownKcal} aliment{unknownKcal > 1 ? 's' : ''} sans calories connues : les totaux sont des minimums.
        </p>
      )}
      {estimated > 0 && <p className="muted small">Dont {formatNumber(estimated, 0)} kcal estimées.</p>}
      {!goals && (
        <button className="btn" onClick={() => go('/objectifs')}>
          Définir mes objectifs
        </button>
      )}
    </section>
  );
}

function MacroRow({
  label,
  value,
  partial,
  range,
}: {
  label: string;
  value: number;
  partial: boolean;
  range: Range | null;
}) {
  const v = formatNumber(value, 0);
  const target = range
    ? range[1] === Infinity
      ? `${range[0]}`
      : range[0] === range[1]
        ? `${range[0]}`
        : `${range[0]}–${range[1]}`
    : null;
  return (
    <div className="macro-row">
      <span>{label}</span>
      <span className="num">
        <strong>
          {partial ? '≥ ' : ''}
          {v}
        </strong>
        {target && <span className="muted"> / {target}</span>} g
      </span>
      {range && (
        <>
          <Bar value={value} min={range[0]} max={range[1] === Infinity ? range[0] : range[1]} />
          <span className="muted small">{range[1] === Infinity ? minText(value, range[0], partial) : rangeText(value, range, 'g', partial)}</span>
        </>
      )}
    </div>
  );
}

function rangeText(consumed: number, range: Range, unit: string, partial: boolean): string {
  const s = rangeStatus(consumed, range);
  const n = (x: number) => formatNumber(x, 0);
  if (s.kind === 'within') return range[0] === range[1] ? 'Objectif atteint' : 'Dans ta fourchette';
  if (s.kind === 'above') return `${n(s.over)} ${unit} au-dessus`;
  const prefix = partial ? 'Reste au plus ' : 'Reste ';
  return s.min === s.max ? `${prefix}${n(s.min)} ${unit}` : `${prefix}${n(s.min)} à ${n(s.max)} ${unit}`;
}

/** Objectif « au moins » (protéines). */
function minText(consumed: number, target: number, partial: boolean): string {
  if (consumed >= target) return 'Objectif atteint';
  return `${partial ? 'Reste au plus ' : 'Reste '}${formatNumber(target - consumed, 0)} g`;
}

function CopySheet({
  from,
  meal,
  entries,
  onClose,
}: {
  from: string;
  meal?: Meal;
  entries: Entry[];
  onClose: () => void;
}) {
  const today = todayISO();
  // Copier aujourd'hui → demain ; copier un autre jour → aujourd'hui.
  const [date, setDate] = useState(from === today ? addDays(today, 1) : today);
  const [targetMeal, setTargetMeal] = useState<Meal>(meal ?? defaultMeal());

  async function run() {
    const copies = copyEntries(entries, date, meal ? targetMeal : undefined);
    await db.entries.bulkAdd(copies);
    onClose();
    const where = meal ? `${MEAL_LABELS[targetMeal].toLowerCase()}, ${dayLabel(date).toLowerCase()}` : dayLabel(date).toLowerCase();
    go(date === today ? '/' : `/?d=${date}`, true);
    showToast(`${copies.length} aliment${copies.length > 1 ? 's' : ''} copié${copies.length > 1 ? 's' : ''} : ${where}`, () =>
      db.entries.bulkDelete(copies.map((c) => c.id)),
    );
  }

  return (
    <Sheet title={meal ? `Copier : ${MEAL_LABELS[meal]}` : 'Copier la journée'} onClose={onClose}>
      <p className="muted small">
        {entries.length} aliment{entries.length > 1 ? 's' : ''}, avec les mêmes quantités et valeurs.
      </p>
      <label className="field">
        <span>Vers le jour</span>
        <input type="date" value={date} onChange={(e) => isISODate(e.target.value) && setDate(e.target.value)} />
      </label>
      {meal && (
        <div className="field">
          <span>Dans le repas</span>
          <MealPicker value={targetMeal} onChange={setTargetMeal} />
        </div>
      )}
      <button className="btn primary big" onClick={run} disabled={!meal && date === from}>
        Copier
      </button>
    </Sheet>
  );
}
