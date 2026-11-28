import type { SoundId } from '../art/audio/soundSet';
import { play as sfxPlay } from './sfx';
import { useUiStore } from '../store/uiStore';

// Mute-aware gate for story sounds: typewriter (≤12/s), choice, and Start over.
// Clock is injected so tests can drive fake time.

const MIN_INTERVAL_MS = 83;

export function createSoundGate(
  play: (id: SoundId) => void,
  isEnabled: () => boolean,
  now: () => number,
) {
  let lastPlayedAt = -Infinity;

  return {
    play(id: SoundId): void {
      if (!isEnabled()) return;
      play(id);
    },
    typewriter(id: SoundId): void {
      if (!isEnabled()) return;
      const at = now();
      if (at - lastPlayedAt < MIN_INTERVAL_MS) return;
      lastPlayedAt = at;
      play(id);
    },
  };
}

/** App gate: reads soundEnabled live; silent while muted; no persistence changes. */
export const storySoundGate = createSoundGate(
  sfxPlay,
  () => useUiStore.getState().soundEnabled,
  () => performance.now(),
);
