import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Icon, MealIcon } from '../components/icons';
import { AnimatedNumber, Ring } from '../components/motion';
import { formatSum, MealPicker, Sheet, shortMacros } from '../components/ui';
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
  fromISODate,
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
  const fullDate = fromISODate(date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const label = dayLabel(date, today);

  async function clearMeal(meal: Meal) {
    const removed = entries!.filter((e) => e.meal === meal);
    await db.entries.bulkDelete(removed.map((e) => e.id));
    setMenu(null);
    showToast(`${MEAL_LABELS[meal]} vidé`, () => db.entries.bulkPut(removed).then(() => undefined));
  }

  return (
    <div className="screen">
      <header className="day-head">
        <button className="icon-btn" aria-label="Jour précédent" onClick={() => setDate(addDays(date, -1))}>
          <Icon.ChevronLeft />
        </button>
        <label className="date-title">
          {label !== fullDate && <span className="eyebrow">{fullDate}</span>}
          <h1>{label}</h1>
          <input
            type="date"
            aria-label="Choisir un jour"
            value={date}
            onChange={(e) => isISODate(e.target.value) && setDate(e.target.value)}
          />
        </label>
        <button className="icon-btn" aria-label="Jour suivant" onClick={() => setDate(addDays(date, 1))}>
          <Icon.ChevronRight />
        </button>
      </header>

      {date !== today && (
        <button className="btn quiet slim back-today" onClick={() => setDate(today)}>
          Revenir à aujourd’hui
        </button>
      )}

      <Hero totals={totals} goals={goals} entries={entries} />

      {MEALS.map((meal) => {
        const list = entries.filter((e) => e.meal === meal);
        const t = totalsOf(list);
        return (
          <section key={meal} className={`card meal m-${meal}`}>
            <div className="meal-head">
              <span className="meal-icon">
                <MealIcon meal={meal} />
              </span>
              <div className="meal-title">
                <h3>{MEAL_LABELS[meal]}</h3>
                <span className="muted small">
                  {list.length > 0 ? `${formatSum(t.energyKcal)} kcal · ${shortMacros(t)}` : 'Rien pour l’instant'}
                </span>
              </div>
              {list.length > 0 && (
                <button className="icon-btn ghost" aria-label={`Actions pour ${MEAL_LABELS[meal]}`} onClick={() => setMenu(meal)}>
                  <Icon.More />
                </button>
              )}
              <button className="icon-btn accent" aria-label={`Ajouter au ${MEAL_LABELS[meal].toLowerCase()}`} onClick={() => addTo(meal)}>
                <Icon.Plus />
              </button>
            </div>
            {list.length > 0 && (
              <ul className="list">
                {list.map((e) => (
                  <EntryRow key={e.id} entry={e} />
                ))}
              </ul>
            )}
          </section>
        );
      })}

      {entries.length > 0 && (
        <section className="card stack">
          <label className="switch">
            <span>
              Journée incomplète
              <br />
              <span className="muted small">Oublis, repas non notés : exclue des moyennes du suivi.</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={!!day?.incomplete}
              onChange={(e) => db.days.put({ date, incomplete: e.target.checked })}
            />
          </label>
          <button className="btn" onClick={() => setCopy({})}>
            Copier la journée vers…
          </button>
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
          <span className={v.energyKcal.v === null ? 'unknown' : 'kcal'}>{formatQty('energyKcal', v.energyKcal)}</span>
          <br />
          <span className="muted small">{shortMacros(v)}</span>
        </span>
      </button>
    </li>
  );
}

/** Grand anneau des calories + trois anneaux de macros. */
function Hero({ totals, goals, entries }: { totals: Totals; goals: Goals | undefined; entries: Entry[] }) {
  const t = goals ? computeTargets(goals) : null;
  const kcal = totals.energyKcal;
  const estimated = estimatedKcal(entries);
  // Si une valeur est inconnue, le total est un minimum : le reste est donc un maximum.
  const partial = (key: 'energyKcal' | 'proteins' | 'carbohydrates' | 'fat') => totals[key].unknown > 0 || totals[key].min;
  const zone: [number, number] | undefined = t ? [t.kcal[0] / t.kcal[1], 1] : undefined;
  const status = t ? rangeStatus(kcal.v, t.kcal) : null;

  return (
    <section className="card hero">
      <div className="hero-main">
        <Ring value={kcal.v} max={t?.kcal[1] ?? null} size={140} stroke={12} color="url(#kcal-grad)" zone={zone}>
          <strong className="num-xl">
            {partial('energyKcal') ? '≥' : ''}
            <AnimatedNumber value={kcal.v} />
          </strong>
          <span className="muted small">kcal</span>
        </Ring>
        <div className="hero-side">
          {t ? (
            <>
              <span className="eyebrow">{status?.kind === 'within' ? 'Objectif' : status?.kind === 'above' ? 'Au-dessus de' : 'Reste'}</span>
              <strong className="hero-remaining">
                {status?.kind === 'below' && (
                  <>
                    {partial('energyKcal') ? '≤ ' : ''}
                    {formatNumber(status.min, 0)}
                    <span className="sep">–</span>
                    {formatNumber(status.max, 0)}
                  </>
                )}
                {status?.kind === 'within' && 'Dans ta fourchette'}
                {status?.kind === 'above' && `+${formatNumber(status.over, 0)}`}
              </strong>
              <span className="muted small">
                {status?.kind === 'within' ? `${t.kcal[0]}–${t.kcal[1]} kcal` : `kcal · visé ${t.kcal[0]}–${t.kcal[1]}`}
              </span>
            </>
          ) : (
            <button className="btn primary" onClick={() => go('/objectifs')}>
              Définir mes objectifs
            </button>
          )}
          {estimated > 0 && <span className="chip">dont {formatNumber(estimated, 0)} kcal estimées</span>}
        </div>
      </div>

      <div className="macro-rings">
        <MacroRing k="p" label="Protéines" value={totals.proteins.v} partial={partial('proteins')} range={t ? [t.proteins, Infinity] : null} />
        <MacroRing k="c" label="Glucides" value={totals.carbohydrates.v} partial={partial('carbohydrates')} range={t ? t.carbs : null} />
        <MacroRing k="f" label="Lipides" value={totals.fat.v} partial={partial('fat')} range={t ? [t.fat, t.fat] : null} />
      </div>

      {kcal.unknown > 0 && (
        <p className="muted small center">
          {kcal.unknown} aliment{kcal.unknown > 1 ? 's' : ''} sans calories connues : les totaux sont des minimums.
        </p>
      )}
    </section>
  );
}

function MacroRing({
  k,
  label,
  value,
  partial,
  range,
}: {
  k: 'p' | 'c' | 'f';
  label: string;
  value: number;
  partial: boolean;
  range: Range | null;
}) {
  const max = range ? (range[1] === Infinity ? range[0] : range[1]) : null;
  const target = range ? (range[1] === Infinity || range[0] === range[1] ? `${range[0]}` : `${range[0]}–${range[1]}`) : null;
  return (
    <div className={`macro-ring c-${k}`}>
      <Ring value={value} max={max} size={66} stroke={7} color={`var(--c-${k})`}>
        <strong className="ring-num">
          {partial ? '≥' : ''}
          <AnimatedNumber value={value} />
        </strong>
      </Ring>
      <span className="macro-name">{label}</span>
      <span className="muted small">{target ? `sur ${target} g` : 'g'}</span>
      {range && <span className="small macro-left">{remainingText(value, range, partial)}</span>}
    </div>
  );
}

function remainingText(consumed: number, range: Range, partial: boolean): string {
  const n = (x: number) => formatNumber(x, 0);
  if (range[1] === Infinity) return consumed >= range[0] ? 'atteint' : `${partial ? '≤ ' : ''}reste ${n(range[0] - consumed)}`;
  const s = rangeStatus(consumed, range);
  if (s.kind === 'within') return 'atteint';
  if (s.kind === 'above') return `+${n(s.over)}`;
  return `${partial ? '≤ ' : ''}reste ${s.min === s.max ? n(s.min) : `${n(s.min)}–${n(s.max)}`}`;
}

/** Dégradé de l'anneau des calories (référencé par url(#kcal-grad)). */
export function RingDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        <linearGradient id="kcal-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" style={{ stopColor: 'var(--accent-2)' }} />
          <stop offset="100%" style={{ stopColor: 'var(--accent)' }} />
        </linearGradient>
      </defs>
    </svg>
  );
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
