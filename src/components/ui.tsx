import { useEffect, useState, type ReactNode } from 'react';
import { MEAL_LABELS, MEALS, type Meal } from '../lib/journal';
import { formatNumber, formatQty, type NutrientKey, type QtyValue, type SumValue } from '../lib/nutrients';
import { go } from '../router';
import { Icon } from './icons';

/** Panneau qui monte du bas de l'écran. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h3>{title}</h3>
          <button className="link" onClick={onClose}>
            Fermer
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Choix du repas en 4 gros boutons. */
export function MealPicker({ value, onChange }: { value: Meal; onChange: (m: Meal) => void }) {
  return (
    <div className="segmented" role="radiogroup" aria-label="Repas">
      {MEALS.map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={value === m}
          className={value === m ? 'on' : ''}
          onClick={() => onChange(m)}
        >
          {MEAL_LABELS[m]}
        </button>
      ))}
    </div>
  );
}

const SHORT: Partial<Record<NutrientKey, string>> = {
  energyKcal: 'Calories',
  proteins: 'Protéines',
  carbohydrates: 'Glucides',
  fat: 'Lipides',
};

/** Quatre tuiles : kcal, protéines, glucides, lipides pour une quantité. */
export function MacroTiles({ values }: { values: Record<NutrientKey, QtyValue> }) {
  return (
    <div className="macros">
      {(['energyKcal', 'proteins', 'carbohydrates', 'fat'] as const).map((k) => (
        <div key={k}>
          <span className="muted small">{SHORT[k]}</span>
          <strong className={values[k].v === null ? 'unknown' : ''}>{formatQty(k, values[k])}</strong>
        </div>
      ))}
    </div>
  );
}

/** « P 20 · G 31 · L 4 » ; « ? » pour une valeur inconnue. */
export function shortMacros(v: Record<NutrientKey, QtyValue | SumValue>): string {
  const f = (x: QtyValue | SumValue) => {
    if (x.v === null) return '?';
    const s = formatNumber(x.v, x.v < 10 ? 1 : 0);
    return 'unknown' in x && x.unknown > 0 ? `≥${s}` : s;
  };
  return `P ${f(v.proteins)} · G ${f(v.carbohydrates)} · L ${f(v.fat)}`;
}

/** Total de kcal : « 1 250 », « ≥ 1 250 » si une valeur est inconnue ou minimale. */
export function formatSum(s: SumValue, decimals = 0): string {
  const n = formatNumber(s.v, decimals);
  return s.unknown > 0 || s.min ? `≥ ${n}` : n;
}

export const TABS = [
  { path: '/', label: 'Journal', icon: Icon.Journal },
  { path: '/suivi', label: 'Suivi', icon: Icon.Stats },
  { path: '/aliments', label: 'Aliments', icon: Icon.Food },
  { path: '/reglages', label: 'Réglages', icon: Icon.Settings },
];

/** Barre d'onglets flottante ; la pastille glisse vers l'onglet actif. */
export function BottomNav({ path }: { path: string }) {
  const index = Math.max(0, TABS.findIndex((t) => t.path === path));
  return (
    <nav className="tabbar" style={{ '--i': index } as React.CSSProperties}>
      <span className="tab-indicator" aria-hidden="true" />
      {TABS.map((t) => (
        <button
          key={t.path}
          className={path === t.path ? 'on' : ''}
          aria-current={path === t.path ? 'page' : undefined}
          onClick={() => path !== t.path && go(t.path, true)}
        >
          <t.icon />
          <span>{t.label}</span>
        </button>
      ))}
    </nav>
  );
}

/** Indique si l'appareil est en ligne (mis à jour en direct). */
export function useOnline(): boolean {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    window.addEventListener('online', on);
    window.addEventListener('offline', on);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', on);
    };
  }, []);
  return online;
}
