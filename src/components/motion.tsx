// Anneaux de progression et nombres animés. Respecte « Réduire les animations » (iOS : Accessibilité › Mouvement).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatNumber } from '../lib/nutrients';

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Nombre qui défile jusqu'à sa valeur. */
export function AnimatedNumber({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? value : 0));
  const current = useRef(shown);

  useEffect(() => {
    if (prefersReducedMotion()) {
      current.current = value;
      setShown(value);
      return;
    }
    const from = current.current;
    const start = performance.now();
    const duration = 750;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / duration);
      const v = from + (value - from) * (1 - Math.pow(1 - k, 3));
      current.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return <>{formatNumber(shown, decimals)}</>;
}

/** Vrai juste après le premier affichage : sert à lancer les transitions depuis 0. */
export function useMounted(): boolean {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const raf = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(raf);
  }, []);
  return mounted;
}

/**
 * Anneau de progression. `value / max` remplit l'anneau ; `zone` (fractions de 0 à 1)
 * marque la fourchette visée, par exemple [0.92, 1] pour 2 400–2 600 kcal.
 */
export function Ring({
  value,
  max,
  size,
  stroke,
  color,
  zone,
  children,
}: {
  value: number;
  max: number | null;
  size: number;
  stroke: number;
  color: string;
  zone?: [number, number];
  children?: ReactNode;
}) {
  const mounted = useMounted();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const progress = max && max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const shown = mounted ? progress : 0;
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" />
        {zone && (
          <circle
            className="ring-zone"
            cx={size / 2}
            cy={size / 2}
            r={r}
            strokeWidth={stroke}
            fill="none"
            strokeDasharray={`${(zone[1] - zone[0]) * c} ${c}`}
            strokeDashoffset={-zone[0] * c}
          />
        )}
        {progress > 0 && (
          <circle
            className="ring-progress"
            cx={size / 2}
            cy={size / 2}
            r={r}
            strokeWidth={stroke}
            fill="none"
            stroke={color}
            strokeDasharray={c}
            strokeDashoffset={c * (1 - shown)}
          />
        )}
      </svg>
      {children && <div className="ring-center">{children}</div>}
    </div>
  );
}
