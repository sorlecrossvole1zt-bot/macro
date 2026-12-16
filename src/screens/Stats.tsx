import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { DayBars, shortDate, SplitBar, WeightChart } from '../components/charts';
import { Icon } from '../components/icons';
import { AnimatedNumber } from '../components/motion';
import { Sheet } from '../components/ui';
import { db, getGoals } from '../lib/db';
import { computeTargets, type Targets } from '../lib/goals';
import { addDays, dayLabel, isISODate, todayISO } from '../lib/journal';
import { formatNumber } from '../lib/nutrients';
import {
  dayStats,
  macroSplit,
  parseWeight,
  periodOf,
  rollingAverage,
  shiftPeriod,
  summarize,
  topFoods,
  weightChange,
  weightTrend,
  type Average,
  type DayStat,
  type Period,
  type PeriodKind,
  type Weight,
} from '../lib/stats';
import { showToast } from '../lib/undo';
import { go } from '../router';

/** Récap de la semaine ou du mois, tendances et poids. */
export function Stats({ params }: { params: URLSearchParams }) {
  const today = todayISO();
  const a = params.get('a');
  const [period, setPeriod] = useState<Period>(() =>
    periodOf(params.get('p') === 'mois' ? 'mois' : 'semaine', isISODate(a) ? a : today),
  );
  const kind = period.kind;
  const [selected, setSelected] = useState<string | null>(null);
  const [weighing, setWeighing] = useState(false);

  // Garde la période dans l'adresse (retour depuis une journée).
  useEffect(() => {
    history.replaceState(null, '', `#/suivi?p=${period.kind}&a=${period.start}`);
  }, [period]);

  const from = [period.start, addDays(today, -30)].sort()[0];
  const to = [period.end, today].sort()[1];
  const data = useLiveQuery(
    async () => {
      const [entries, days, weights, goals] = await Promise.all([
        db.entries.where('date').between(from, to, true, true).toArray(),
        db.days.toArray(),
        db.weights.toArray(),
        getGoals(),
      ]);
      return { entries, incomplete: new Set(days.filter((d) => d.incomplete).map((d) => d.date)), weights, goals };
    },
    [from, to],
    null,
  );
  if (!data) return <div className="screen" />;

  const targets = data.goals ? computeTargets(data.goals) : null;
  const stats = dayStats(period.days, data.entries, data.incomplete, today);
  const summary = summarize(stats, targets);
  const recent = dayStats(
    Array.from({ length: 30 }, (_, i) => addDays(today, i - 30)),
    data.entries,
    data.incomplete,
    today,
  );
  const r7 = rollingAverage(recent, today, 7);
  const r30 = rollingAverage(recent, today, 30);
  const counted = stats.filter((d) => d.status === 'counted');
  const split = macroSplit(summary.proteins.v, summary.carbohydrates.v, summary.fat.v);
  const foods = topFoods(counted);
  const sel = stats.find((d) => d.date === selected) ?? null;
  const isCurrent = period.start <= today && today <= period.end;

  const change = (n: number) => {
    setSelected(null);
    setPeriod(shiftPeriod(period, n));
  };
  const switchKind = (k: PeriodKind) => {
    setSelected(null);
    setPeriod(periodOf(k, isCurrent ? today : period.start));
  };

  return (
    <div className="screen">
      <header className="page-title">
        <span className="eyebrow">Récap</span>
        <h1>Suivi</h1>
      </header>

      <div className="pill-tabs" role="tablist" style={{ '--n': 2, '--i': kind === 'semaine' ? 0 : 1 } as React.CSSProperties}>
        <span className="pill-indicator" />
        <button role="tab" aria-selected={kind === 'semaine'} className={kind === 'semaine' ? 'on' : ''} onClick={() => switchKind('semaine')}>
          Semaine
        </button>
        <button role="tab" aria-selected={kind === 'mois'} className={kind === 'mois' ? 'on' : ''} onClick={() => switchKind('mois')}>
          Mois
        </button>
      </div>

      <div className="period-nav">
        <button className="icon-btn" aria-label="Période précédente" onClick={() => change(-1)}>
          <Icon.ChevronLeft />
        </button>
        <strong key={period.start} className="period-label">
          {period.label}
        </strong>
        <button className="icon-btn" aria-label="Période suivante" onClick={() => change(1)} disabled={period.end >= today}>
          <Icon.ChevronRight />
        </button>
      </div>

      <section className="card" key={`sum-${period.start}`}>
        <span className="eyebrow">Moyenne par jour</span>
        {summary.counted === 0 ? (
          <p className="muted">
            Aucune journée comptée sur cette période. Une journée compte une fois terminée, si elle contient au moins un
            aliment et n’est pas marquée incomplète.
          </p>
        ) : (
          <>
            <p className="stat-hero">
              <strong className="num-xl">
                {summary.kcal.min ? '≥ ' : ''}
                <AnimatedNumber value={summary.kcal.v} />
              </strong>{' '}
              <span>kcal</span>
            </p>
            <p className="muted small">
              Sur {summary.counted} jour{summary.counted > 1 ? 's' : ''} compté{summary.counted > 1 ? 's' : ''}
              {summary.incomplete > 0 && ` · ${summary.incomplete} incomplet${summary.incomplete > 1 ? 's' : ''} exclu${summary.incomplete > 1 ? 's' : ''}`}
              {isCurrent && ' · aujourd’hui compté demain'}
            </p>
            {summary.inRange !== null && targets && (
              <p className="chip-line">
                <span className="chip">
                  {summary.inRange} jour{summary.inRange > 1 ? 's' : ''} sur {summary.counted} dans ta fourchette{' '}
                  {targets.kcal[0]}–{targets.kcal[1]}
                </span>
              </p>
            )}
            <div className="macro-avg">
              <MacroAvg k="p" label="Protéines" avg={summary.proteins} target={targets?.proteins} perKg={data.goals?.weightKg} />
              <MacroAvg k="c" label="Glucides" avg={summary.carbohydrates} target={targets ? `${targets.carbs[0]}–${targets.carbs[1]}` : undefined} />
              <MacroAvg k="f" label="Lipides" avg={summary.fat} target={targets?.fat} />
            </div>
            {summary.estimatedShare > 0 && (
              <p className="muted small">Dont {Math.round(summary.estimatedShare * 100)} % de calories estimées (repas dehors).</p>
            )}
          </>
        )}
      </section>

      <section className="card" key={`chart-${period.start}`}>
        <div className="card-head">
          <h3>Calories par jour</h3>
          {targets && <span className="legend small muted"><span className="key band-key" /> fourchette</span>}
        </div>
        <DayBars stats={stats} range={targets?.kcal ?? null} selected={selected} onSelect={setSelected} />
        {sel ? <DayDetail day={sel} targets={targets} /> : <p className="muted small center">Touche une barre pour voir le jour.</p>}
        <details className="table-view">
          <summary>Détail par jour</summary>
          <table className="nutri">
            <tbody>
              {stats
                .filter((d) => d.status !== 'future')
                .map((d) => (
                  <tr key={d.date}>
                    <th scope="row">{shortDate(d.date)}</th>
                    <td>{d.entries.length ? `${formatNumber(d.totals.energyKcal.v, 0)} kcal` : '–'}</td>
                    <td className="muted small">{STATUS[d.status]}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </details>
      </section>

      {split && summary.counted > 0 && (
        <section className="card">
          <h3>D’où viennent tes calories</h3>
          <SplitBar split={split} />
        </section>
      )}

      {foods.length > 0 && (
        <section className="card">
          <h3>Ce qui pèse le plus</h3>
          <ul className="list top-foods">
            {foods.map((f) => (
              <li key={f.key}>
                <span className="tf-name">
                  {f.name}
                  <span className="muted small"> · {f.count}×</span>
                </span>
                <span className="tf-bar">
                  <span style={{ width: `${Math.max(4, (f.kcal / foods[0].kcal) * 100)}%` }} />
                </span>
                <span className="tf-val">
                  {formatNumber(f.kcal, 0)} <span className="muted small">kcal · {Math.round(f.share * 100)} %</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h3>Tendance</h3>
        <div className="trend-grid">
          <Trend label="7 derniers jours" r={r7} />
          <Trend label="30 derniers jours" r={r30} />
        </div>
      </section>

      <WeightCard weights={data.weights} onAdd={() => setWeighing(true)} />

      {weighing && <WeightSheet weights={data.weights} onClose={() => setWeighing(false)} />}
    </div>
  );
}

const STATUS: Record<DayStat['status'], string> = {
  counted: 'compté',
  empty: 'vide',
  incomplete: 'incomplet',
  today: 'en cours',
  future: '',
};

function MacroAvg({
  k,
  label,
  avg,
  target,
  perKg,
}: {
  k: 'p' | 'c' | 'f';
  label: string;
  avg: Average;
  target?: number | string;
  perKg?: number;
}) {
  return (
    <div className={`macro-tile c-${k}`}>
      <span className="muted small">{label}</span>
      <strong>
        {avg.min ? '≥ ' : ''}
        <AnimatedNumber value={avg.v} /> g
      </strong>
      {target !== undefined && <span className="muted tiny">visé {target}</span>}
      {perKg ? <span className="muted tiny">{formatNumber(avg.v / perKg, 1)} g/kg</span> : null}
    </div>
  );
}

function DayDetail({ day, targets }: { day: DayStat; targets: Targets | null }) {
  const t = day.totals;
  const status =
    day.status === 'incomplete'
      ? 'Journée marquée incomplète : exclue des moyennes.'
      : day.status === 'today'
        ? 'Journée en cours : comptée demain.'
        : day.status === 'empty'
          ? 'Rien de noté ce jour-là.'
          : targets && t.energyKcal.v >= targets.kcal[0] && t.energyKcal.v <= targets.kcal[1]
            ? 'Dans ta fourchette.'
            : null;
  return (
    <div className="day-detail" key={day.date}>
      <div>
        <strong>{dayLabel(day.date)}</strong>
        {day.entries.length > 0 ? (
          <p className="small">
            {formatNumber(t.energyKcal.v, 0)} kcal
            <br />
            <span className="muted">
              P {formatNumber(t.proteins.v, 0)} · G {formatNumber(t.carbohydrates.v, 0)} · L {formatNumber(t.fat.v, 0)} g
            </span>
          </p>
        ) : (
          <p className="muted small">—</p>
        )}
        {status && <p className="muted small">{status}</p>}
      </div>
      <button className="btn slim" onClick={() => go(day.date === todayISO() ? '/' : `/?d=${day.date}`)}>
        Ouvrir
      </button>
    </div>
  );
}

function Trend({ label, r }: { label: string; r: ReturnType<typeof rollingAverage> }) {
  return (
    <div className="trend-tile">
      <span className="muted small">{label}</span>
      {r.counted === 0 ? (
        <strong className="muted">—</strong>
      ) : (
        <>
          <strong>
            {r.kcal.min ? '≥ ' : ''}
            <AnimatedNumber value={r.kcal.v} /> <span className="unit">kcal</span>
          </strong>
          <span className="muted tiny">{formatNumber(r.proteins.v, 0)} g de protéines</span>
          <span className="muted tiny">
            {r.counted} jour{r.counted > 1 ? 's' : ''} compté{r.counted > 1 ? 's' : ''}
          </span>
        </>
      )}
    </div>
  );
}

function WeightCard({ weights, onAdd }: { weights: Weight[]; onAdd: () => void }) {
  const trend = weightTrend(weights);
  const last = trend[trend.length - 1];
  const shown = last ? trend.filter((p) => p.date >= addDays(last.date, -60)) : [];
  const delta = weightChange(trend, 30);
  return (
    <section className="card">
      <div className="card-head">
        <h3>Poids</h3>
        <button className="btn slim inline" onClick={onAdd}>
          <Icon.Scale /> Peser
        </button>
      </div>
      {!last ? (
        <p className="muted">Ajoute une pesée (facultatif). La moyenne sur 7 jours lisse les variations d’un jour à l’autre.</p>
      ) : (
        <>
          <div className="trend-grid">
            <div className="trend-tile">
              <span className="muted small">Moyenne 7 jours</span>
              <strong>
                <AnimatedNumber value={last.avg7} decimals={1} /> <span className="unit">kg</span>
              </strong>
            </div>
            <div className="trend-tile">
              <span className="muted small">Sur 30 jours</span>
              <strong>
                {delta === null ? '—' : `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${formatNumber(Math.abs(delta), 1)}`}{' '}
                {delta !== null && <span className="unit">kg</span>}
              </strong>
            </div>
          </div>
          {shown.length > 1 && <WeightChart points={shown} />}
        </>
      )}
    </section>
  );
}

function WeightSheet({ weights, onClose }: { weights: Weight[]; onClose: () => void }) {
  const today = todayISO();
  const [date, setDate] = useState(today);
  const [kg, setKg] = useState('');
  const value = parseWeight(kg);
  const recent = [...weights].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 8);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (value === null) return;
    const before = await db.weights.get(date);
    await db.weights.put({ date, kg: value, at: Date.now() });
    setKg('');
    showToast(`${formatNumber(value, 1)} kg enregistré`, () =>
      before ? db.weights.put(before).then(() => undefined) : db.weights.delete(date),
    );
  }

  async function remove(w: Weight) {
    await db.weights.delete(w.date);
    showToast(`Pesée du ${shortDate(w.date)} supprimée`, () => db.weights.put(w).then(() => undefined));
  }

  return (
    <Sheet title="Pesée" onClose={onClose}>
      <form onSubmit={save}>
        <div className="row">
          <label className="field">
            <span>Poids (kg)</span>
            <input
              inputMode="decimal"
              autoFocus
              placeholder="74,5"
              value={kg}
              onChange={(e) => setKg(e.target.value)}
            />
          </label>
          <label className="field">
            <span>Jour</span>
            <input type="date" value={date} max={today} onChange={(e) => isISODate(e.target.value) && setDate(e.target.value)} />
          </label>
        </div>
        {kg.trim() !== '' && value === null && <p className="note">Poids non reconnu (ex. 74,5).</p>}
        <p className="muted small">Conseil : pèse-toi le matin, à jeun, dans les mêmes conditions.</p>
        <button className="btn primary big" type="submit" disabled={value === null}>
          Enregistrer
        </button>
      </form>
      {recent.length > 0 && (
        <ul className="list">
          {recent.map((w) => (
            <li key={w.date}>
              <span>
                {shortDate(w.date)} · <strong>{formatNumber(w.kg, 1)} kg</strong>
              </span>
              <button className="link" onClick={() => remove(w)}>
                Supprimer
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
