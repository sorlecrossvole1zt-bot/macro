import { useLiveQuery } from 'dexie-react-hooks';
import { getGoals } from '../lib/db';
import { computeTargets } from '../lib/goals';
import { go } from '../router';

export function Settings() {
  const goals = useLiveQuery(() => getGoals(), [], null);
  const t = goals ? computeTargets(goals) : null;
  return (
    <div className="screen">
      <header className="page-title">
        <span className="eyebrow">Macro</span>
        <h1>Réglages</h1>
      </header>

      <section className="card">
        <h3>Objectifs</h3>
        {goals === undefined && <p className="muted">Pas encore d’objectifs.</p>}
        {t && goals && (
          <p>
            {t.kcal[0]}–{t.kcal[1]} kcal
            <br />
            <span className="muted small">
              Protéines {t.proteins} g ({goals.proteinPerKg} g/kg) · lipides {t.fat} g ({goals.fatPerKg} g/kg) · glucides{' '}
              {t.carbs[0] === t.carbs[1] ? t.carbs[0] : `${t.carbs[0]}–${t.carbs[1]}`} g · poids de référence{' '}
              {goals.weightKg} kg
            </span>
          </p>
        )}
        <button className="btn" onClick={() => go('/objectifs')}>
          {goals ? 'Modifier mes objectifs' : 'Définir mes objectifs'}
        </button>
      </section>

      <section className="card">
        <h3>Sauvegarde</h3>
        <p className="muted small">Export, import et transfert iPhone ↔ Mac arrivent à l’étape 3.</p>
      </section>

      <section className="card">
        <button className="btn" onClick={() => go('/a-propos')}>
          Infos, données et sources
        </button>
      </section>
    </div>
  );
}
