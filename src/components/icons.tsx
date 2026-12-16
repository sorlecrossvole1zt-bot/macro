// Icônes au trait (24 × 24), couleur héritée du texte.
import type { ReactNode } from 'react';
import type { Meal } from '../lib/journal';

function Svg({ children, size = 24 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export const Icon = {
  Journal: () => (
    <Svg>
      <rect x="4" y="3.5" width="16" height="17" rx="4" />
      <path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4" />
    </Svg>
  ),
  Stats: () => (
    <Svg>
      <path d="M5 19.5v-6M10 19.5V9M15 19.5v-9.5M20 19.5V5" />
    </Svg>
  ),
  Food: () => (
    <Svg>
      <path d="M12 7.5c-1.6-1.7-4.3-2-6-.4-2.2 2-1.7 6.2.1 9.2 1.5 2.5 3.6 4.4 5.9 3.2 2.3 1.2 4.4-.7 5.9-3.2 1.8-3 2.3-7.2.1-9.2-1.7-1.6-4.4-1.3-6 .4z" />
      <path d="M12 7.5c0-2.2 1.1-3.6 3.2-4.2" />
    </Svg>
  ),
  Settings: () => (
    <Svg>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2.2" />
      <circle cx="9" cy="17" r="2.2" />
    </Svg>
  ),
  ChevronLeft: () => (
    <Svg size={22}>
      <path d="M14.5 5.5 8 12l6.5 6.5" />
    </Svg>
  ),
  ChevronRight: () => (
    <Svg size={22}>
      <path d="M9.5 5.5 16 12l-6.5 6.5" />
    </Svg>
  ),
  Plus: () => (
    <Svg size={22}>
      <path d="M12 5v14M5 12h14" />
    </Svg>
  ),
  More: () => (
    <Svg size={22}>
      <circle cx="6" cy="12" r="1" fill="currentColor" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
      <circle cx="18" cy="12" r="1" fill="currentColor" />
    </Svg>
  ),
  Scan: () => (
    <Svg size={22}>
      <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
      <path d="M8 8.5v7M11 8.5v7M13.5 8.5v7M16 8.5v7" />
    </Svg>
  ),
  Scale: () => (
    <Svg size={22}>
      <rect x="3.5" y="4" width="17" height="16" rx="5" />
      <path d="M9 9.5a4 4 0 0 1 6 0M12 9.5l1.2-1.6" />
    </Svg>
  ),
};

/** Icône de chaque repas. */
export function MealIcon({ meal }: { meal: Meal }) {
  switch (meal) {
    case 'petit-dej':
      return (
        <Svg size={22}>
          <path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 4.5v3M5.6 10.1l1.5 1.5M18.4 10.1l-1.5 1.5" />
        </Svg>
      );
    case 'dejeuner':
      return (
        <Svg size={22}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" />
        </Svg>
      );
    case 'diner':
      return (
        <Svg size={22}>
          <path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z" />
        </Svg>
      );
    default:
      return (
        <Svg size={22}>
          <circle cx="12" cy="12" r="8" />
          <circle cx="9" cy="10" r="0.9" fill="currentColor" />
          <circle cx="14.5" cy="9" r="0.9" fill="currentColor" />
          <circle cx="13.5" cy="14.5" r="0.9" fill="currentColor" />
          <circle cx="9" cy="14.5" r="0.7" fill="currentColor" />
        </Svg>
      );
  }
}
