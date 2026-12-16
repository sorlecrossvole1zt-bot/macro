// Graphiques en SVG, sans bibliothèque : calories par jour, poids, répartition des macros.
import { useRef, useState } from 'react';
import type { Range } from '../lib/goals';
import { fromISODate } from '../lib/journal';
import { formatNumber } from '../lib/nutrients';
import type { DayStat, WeightPoint } from '../lib/stats';

const W = 340;

function niceStep(max: number, maxTicks: number): number {
  for (const s of [0.5, 1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2000, 5000]) if (max / s <= maxTicks) return s;
  return 10000;
}

/** Barre au sommet arrondi, posée sur la ligne de base. */
function barPath(x: number, y: number, w: number, base: number): string {
  const h = base - y;
  const r = Math.min(4, w / 2, h);
  return `M${x},${base}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${base}Z`;
}

const INITIALS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

/** Calories de chaque jour de la période, avec la fourchette visée en bande. */
export function DayBars({
  stats,
  range,
  selected,
  onSelect,
}: {
  stats: DayStat[];
  range: Range | null;
  selected: string | null;
  onSelect: (date: string) => void;
}) {
  const H = 180;
  const pad = { l: 34, r: 6, t: 18, b: 22 };
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;
  const values = stats.map((d) => (d.status === 'empty' || d.status === 'future' ? 0 : d.totals.energyKcal.v));
  const top = Math.max(...values, range?.[1] ?? 0, 500) * 1.08;
  const step = niceStep(top, 4);
  const yMax = Math.ceil(top / step) * step;
  const y = (v: number) => pad.t + plotH - (v / yMax) * plotH;
  const base = y(0);
  const slot = plotW / stats.length;
  const barW = Math.max(3, Math.min(28, slot * 0.64));
  const ticks: number[] = [];
  for (let v = step; v <= yMax + 0.1; v += step) ticks.push(v);
  const month = stats.length > 7;

  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Calories par jour">
      {ticks.map((t) => (
        <g key={t}>
          <line className="grid" x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} />
          <text className="axis" x={pad.l - 6} y={y(t) + 3} textAnchor="end">
            {t >= 1000 ? `${formatNumber(t / 1000, 1)}k` : t}
          </text>
        </g>
      ))}
      {range && (
        <rect className="band" x={pad.l} width={plotW} y={y(range[1])} height={Math.max(2, y(range[0]) - y(range[1]))} rx={3} />
      )}
      <line className="baseline" x1={pad.l} x2={W - pad.r} y1={base} y2={base} />
      {stats.map((d, i) => {
        const v = values[i];
        const x = pad.l + i * slot + (slot - barW) / 2;
        const day = fromISODate(d.date);
        const label = month ? ([1, 5, 10, 15, 20, 25].includes(day.getDate()) || i === stats.length - 1 ? String(day.getDate()) : '') : INITIALS[day.getDay()];
        const isSel = selected === d.date;
        return (
          <g key={d.date}>
            {v > 0 && (
              <path
                className={`day-bar s-${d.status}${isSel ? ' sel' : ''}${selected && !isSel ? ' dim' : ''}`}
                d={barPath(x, y(v), barW, base)}
                style={{ animationDelay: `${i * (month ? 12 : 40)}ms` }}
              />
            )}
            {isSel && v > 0 && (
              <text className="bar-label" x={x + barW / 2} y={y(v) - 5} textAnchor="middle">
                {formatNumber(v, 0)}
              </text>
            )}
            {label && (
              <text className={`axis${isSel ? ' strong' : ''}`} x={x + barW / 2} y={H - 6} textAnchor="middle">
                {label}
              </text>
            )}
            {/* Zone de toucher plus large que la barre. */}
            <rect
              className="hit"
              x={pad.l + i * slot}
              y={pad.t}
              width={slot}
              height={plotH + pad.b}
              onClick={() => onSelect(d.date)}
              onMouseEnter={() => onSelect(d.date)}
            >
              <title>{d.date}</title>
            </rect>
          </g>
        );
      })}
    </svg>
  );
}

/** Pesées (points) et moyenne sur 7 jours (ligne). */
export function WeightChart({ points }: { points: WeightPoint[] }) {
  const H = 170;
  const pad = { l: 34, r: 10, t: 14, b: 22 };
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  if (points.length === 0) return null;

  const first = points[0].date;
  const last = points[points.length - 1].date;
  const span = Math.max(1, daysBetween(first, last));
  const kgs = points.flatMap((p) => [p.kg, p.avg7]);
  const lo = Math.floor((Math.min(...kgs) - 0.3) * 2) / 2;
  const hi = Math.ceil((Math.max(...kgs) + 0.3) * 2) / 2;
  const x = (date: string) => pad.l + (daysBetween(first, date) / span) * plotW;
  const y = (kg: number) => pad.t + plotH - ((kg - lo) / (hi - lo)) * plotH;
  const step = niceStep(hi - lo, 4);
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 10) / 10);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.avg7).toFixed(1)}`).join('');
  const h = hover !== null ? points[hover] : points[points.length - 1];

  function pick(clientX: number) {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box) return;
    const vx = ((clientX - box.left) / box.width) * W;
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(p.date) - vx) < Math.abs(x(points[best].date) - vx)) best = i;
    });
    setHover(best);
  }

  return (
    <div className="weight-chart">
      <p className="chart-readout">
        <span className="muted small">{shortDate(h.date)}</span> <strong>{formatNumber(h.kg, 1)} kg</strong>
        <span className="muted small"> · moyenne 7 j {formatNumber(h.avg7, 1)} kg</span>
      </p>
      <svg
        ref={svgRef}
        className="chart"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Évolution du poids"
        onPointerMove={(e) => pick(e.clientX)}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid" x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} />
            <text className="axis" x={pad.l - 6} y={y(t) + 3} textAnchor="end">
              {formatNumber(t, 1)}
            </text>
          </g>
        ))}
        {hover !== null && <line className="guide" x1={x(h.date)} x2={x(h.date)} y1={pad.t} y2={pad.t + plotH} />}
        <path className="trend" d={line} />
        {points.map((p, i) => (
          <circle key={p.date} className={`dot${hover === i ? ' on' : ''}`} cx={x(p.date)} cy={y(p.kg)} r={hover === i ? 5 : 3.5} />
        ))}
        <text className="axis" x={pad.l} y={H - 6}>
          {shortDate(first)}
        </text>
        <text className="axis" x={W - pad.r} y={H - 6} textAnchor="end">
          {shortDate(last)}
        </text>
      </svg>
      <p className="legend small muted">
        <span className="key dot-key" /> pesées <span className="key line-key" /> moyenne sur 7 jours
      </p>
    </div>
  );
}

/** Part des calories venant des protéines, glucides et lipides. */
export function SplitBar({ split }: { split: { p: number; c: number; f: number } }) {
  const parts = [
    { key: 'p', label: 'Protéines', v: split.p },
    { key: 'c', label: 'Glucides', v: split.c },
    { key: 'f', label: 'Lipides', v: split.f },
  ];
  return (
    <div>
      <div className="split" role="img" aria-label={parts.map((p) => `${p.label} ${Math.round(p.v * 100)} %`).join(', ')}>
        {parts.map((p) => (
          <span key={p.key} className={`seg c-${p.key}`} style={{ flexGrow: Math.max(p.v, 0.001) }} />
        ))}
      </div>
      <div className="split-legend">
        {parts.map((p) => (
          <span key={p.key}>
            <i className={`key c-${p.key}`} />
            {p.label} <strong>{Math.round(p.v * 100)} %</strong>
          </span>
        ))}
      </div>
    </div>
  );
}

function daysBetween(a: string, b: string): number {
  return Math.round((fromISODate(b).getTime() - fromISODate(a).getTime()) / 86_400_000);
}

export function shortDate(iso: string): string {
  return fromISODate(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

