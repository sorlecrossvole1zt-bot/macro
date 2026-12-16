import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db, getGoals } from '../lib/db';
import { computeTargets, goalsWarnings, validateGoals, type Goals } from '../lib/goals';
import { formatNumber, parseValue } from '../lib/nutrients';
import { weightTrend } from '../lib/stats';
import { showToast } from '../lib/undo';
import { back, go } from '../router';

export function GoalsScreen({ first }: { first: boolean }) {
  const goals = useLiveQuery(() => getGoals(), [], null);
  const weights = useLiveQuery(() => db.weights.toArray(), [], null);
  if (goals === null || weights === null) return <div className="screen" />;
  const trend = weightTrend(weights);
  return <GoalsForm goals={goals} first={first} avgWeight={trend.length ? trend[trend.length - 1].avg7 : undefined} />;
}

type F = 'kcalMin' | 'kcalMax' | 'weightKg' | 'proteinPerKg' | 'fatPerKg' | 'carbsG';

function GoalsForm({ goals, first, avgWeight }: { goals?: Goals; first: boolean; avgWeight?: number }) {
  const init = (x: number | undefined) => (x === undefined ? '' : formatNumber(x, 2));
  const [f, setF] = useState<Record<F, string>>({
    kcalMin: init(goals?.kcalMin),
    kcalMax: init(goals?.kcalMax),
    weightKg: init(goals?.weightKg),
    proteinPerKg: init(goals?.proteinPerKg),
    fatPerKg: init(goals?.fatPerKg),
    carbsG: init(goals?.carbsG),
  });
  const [carbsFixed, setCarbsFixed] = useState(goals?.carbsG !== undefined);
  const [tried, setTried] = useState(false);

  const n = (k: F): number | undefined => {
    const p = parseValue(f[k]);
    return p.kind === 'number' ? p.value : undefined;
  };
  const draft: Partial<Goals> = {
    kcalMin: n('kcalMin'),
    kcalMax: n('kcalMax'),
    weightKg: n('weightKg'),
    proteinPerKg: n('proteinPerKg'),
    fatPerKg: n('fatPerKg'),
    carbsG: carbsFixed ? (n('carbsG') ?? NaN) : undefined,
  };
  const errors = validateGoals(draft);
  const valid = errors.length === 0 ? (draft as Goals) : null;
  const targets = valid ? computeTargets(valid) : null;
  const warnings = valid ? goalsWarnings(valid) : [];
  const set = (k: F) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const grams = (perKg: number | undefined) =>
    perKg !== undefined && draft.weightKg ? `= ${Math.round(perKg * draft.weightKg)} g par jour` : '';

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!valid) return;
    const clean: Goals = { ...valid };
    if (!carbsFixed) delete clean.carbsG;
    await db.meta.bulkPut([
      { key: 'goals', value: clean },
      { key: 'onboarded', value: true },
    ]);
    if (first) go('/', true);
    else {
      showToast('Objectifs enregistrés');
      back('/reglages');
    }
  }

  async function later() {
    await db.meta.put({ key: 'onboarded', value: true });
    go('/', true);
  }

  return (
    <div className="screen">
      <header className="bar">
        {first ? <span /> : (
          <button className="link" onClick={() => back('/reglages')}>
            ‹ Retour
          </button>
        )}
        <h1>Objectifs</h1>
        <span />
      </header>

      {first && (
        <p className="card">
          Bienvenue dans Macro. Règle tes objectifs du jour : tu pourras les changer à tout moment dans Réglages.
        </p>
      )}

      <form onSubmit={save}>
        <section className="card">
          <h3>Calories par jour</h3>
          <div className="row">
            <label className="field">
              <span>Minimum (kcal)</span>
              <input inputMode="numeric" value={f.kcalMin} onChange={set('kcalMin')} placeholder="2400" />
            </label>
            <label className="field">
              <span>Maximum (kcal)</span>
              <input inputMode="numeric" value={f.kcalMax} onChange={set('kcalMax')} placeholder="2600" />
            </label>
          </div>
          <p className="muted small">Une fourchette plutôt qu’un chiffre exact : une journée dedans est une bonne journée.</p>
        </section>

        <section className="card">
          <h3>Macros</h3>
          <label className="field">
            <span>Poids de référence (kg)</span>
            <input inputMode="decimal" value={f.weightKg} onChange={set('weightKg')} placeholder="75" />
          </label>
          {avgWeight !== undefined && Math.abs((n('weightKg') ?? 0) - avgWeight) >= 0.05 && (
            <button type="button" className="link small" onClick={() => setF({ ...f, weightKg: formatNumber(avgWeight, 1) })}>
              Utiliser ta moyenne sur 7 jours : {formatNumber(avgWeight, 1)} kg
            </button>
          )}
          <div className="row">
            <label className="field">
              <span>Protéines (g par kg)</span>
              <input inputMode="decimal" value={f.proteinPerKg} onChange={set('proteinPerKg')} placeholder="1,8" />
            </label>
            <label className="field">
              <span>Lipides (g par kg)</span>
              <input inputMode="decimal" value={f.fatPerKg} onChange={set('fatPerKg')} placeholder="0,9" />
            </label>
          </div>
          <div className="row muted small">
            <span>{grams(draft.proteinPerKg)}</span>
            <span>{grams(draft.fatPerKg)}</span>
          </div>
          <p className="muted small">
            Repères souvent cités en musculation : protéines 1,6 à 2,2 g/kg, lipides 0,8 à 1 g/kg. À adapter à ta
            situation.
          </p>

          <div className="field">
            <span>Glucides</span>
            <label className="check">
              <input type="radio" name="carbs" checked={!carbsFixed} onChange={() => setCarbsFixed(false)} />
              <span>Le reste des calories{targets && !carbsFixed && ` (${targets.carbs[0]} à ${targets.carbs[1]} g)`}</span>
            </label>
            <label className="check">
              <input type="radio" name="carbs" checked={carbsFixed} onChange={() => setCarbsFixed(true)} />
              <span>Quantité fixe</span>
            </label>
            {carbsFixed && (
              <input inputMode="numeric" value={f.carbsG} onChange={set('carbsG')} placeholder="300" aria-label="Glucides en g" />
            )}
          </div>
        </section>

        {targets && (
          <section className="card">
            <h3>Ta journée type</h3>
            <p>
              {targets.kcal[0]}–{targets.kcal[1]} kcal · protéines {targets.proteins} g · lipides {targets.fat} g · glucides{' '}
              {targets.carbs[0] === targets.carbs[1] ? targets.carbs[0] : `${targets.carbs[0]}–${targets.carbs[1]}`} g
            </p>
            {warnings.map((w) => (
              <p key={w} className="notice small">
                {w}
              </p>
            ))}
          </section>
        )}

        {tried && errors.length > 0 && (
          <section className="card notice">
            {errors.map((e) => (
              <p key={e} className="small">
                {e}
              </p>
            ))}
          </section>
        )}

        <div className="stack">
          <button className="btn primary big" type="submit">
            Enregistrer
          </button>
          {first && (
            <button className="btn quiet" type="button" onClick={later}>
              Plus tard
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
