// Petite pile d'annulation : chaque action destructive enregistre de quoi revenir en arrière.
type Listener = (toast: Toast | null) => void;

export interface Toast {
  id: number;
  message: string;
  undo?: () => Promise<void> | void;
}

let current: Toast | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let counter = 0;
const listeners = new Set<Listener>();

export function showToast(message: string, undo?: Toast['undo'], durationMs = 6000) {
  current = { id: ++counter, message, undo };
  listeners.forEach((l) => l(current));
  clearTimeout(timer);
  timer = setTimeout(() => dismissToast(), durationMs);
}

export function dismissToast() {
  current = null;
  listeners.forEach((l) => l(null));
}

export function subscribeToast(l: Listener): () => void {
  listeners.add(l);
  l(current);
  return () => listeners.delete(l);
}
