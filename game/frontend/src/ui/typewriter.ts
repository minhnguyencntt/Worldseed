// Pure typewriter logic: no DOM, no timers.
export const MS_PER_CHAR = 40;

export interface RevealOptions {
  reducedMotion?: boolean;
}

export function revealCount(text: string, elapsedMs: number, opts: RevealOptions = {}): number {
  if (opts.reducedMotion) return text.length;
  const n = Math.floor(Math.max(0, elapsedMs) / MS_PER_CHAR);
  return Math.min(text.length, n);
}

export function skipCount(text: string): number {
  return text.length;
}

export function visibleText(text: string, count: number): string {
  return text.slice(0, Math.max(0, Math.min(text.length, count)));
}

export function isComplete(text: string, count: number): boolean {
  return count >= text.length;
}
