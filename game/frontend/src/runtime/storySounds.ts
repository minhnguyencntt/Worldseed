import type { SoundId } from '../art/audio/soundSet';

// Story typewriter: plays at most once every 83 ms (~12/s). Silent while muted.
// Clock is injected so tests can drive fake time.

const TYPEWRITER: SoundId = 'typewriter';
const MIN_INTERVAL_MS = 83;

let lastPlayedAt = -Infinity;

export function playTypewriterThrottled(
  play: (id: SoundId) => void,
  now: () => number,
  soundEnabled: boolean,
): void {
  if (!soundEnabled) return;
  const at = now();
  if (at - lastPlayedAt < MIN_INTERVAL_MS) return;
  lastPlayedAt = at;
  play(TYPEWRITER);
}
