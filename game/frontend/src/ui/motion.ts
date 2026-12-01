// Shared reduced-motion helper: one place that says whether animation is allowed.

const QUERY = '(prefers-reduced-motion: reduce)';

type Listener = (allowed: boolean) => void;

const listeners = new Set<Listener>();
let allowed = true;
let started = false;

function start(): void {
  if (started) return;
  started = true;
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
  const mql = window.matchMedia(QUERY);
  allowed = !mql.matches;
  const onChange = (event: { matches: boolean }) => {
    allowed = !event.matches;
    for (const listener of [...listeners]) listener(allowed);
  };
  if (typeof mql.addEventListener === 'function') mql.addEventListener('change', onChange);
  else if (typeof mql.addListener === 'function') mql.addListener(onChange);
}

/** False when the player prefers reduced motion, true otherwise. */
export function isAnimationAllowed(): boolean {
  start();
  return allowed;
}

/** Calls `listener` when the preference changes. Returns an unsubscribe function. */
export function subscribe(listener: Listener): () => void {
  start();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
