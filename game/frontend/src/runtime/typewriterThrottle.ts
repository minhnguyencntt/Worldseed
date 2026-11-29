// Typewriter tick cadence cap: at most 12 ticks per second.
export const TYPEWRITER_MIN_GAP_MS = 1000 / 12;

// Returns tick(): true only when at least minGapMs has passed since the last true result.
// Clock is injected so tests can drive fake time.
export function createTypewriterThrottle(
  now: () => number,
  minGapMs: number = TYPEWRITER_MIN_GAP_MS,
): { tick(): boolean } {
  let last = -Infinity;
  return {
    tick(): boolean {
      const at = now();
      if (at - last < minGapMs) return false;
      last = at;
      return true;
    },
  };
}
