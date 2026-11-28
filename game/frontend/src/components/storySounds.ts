import type { SoundId } from '../art/audio/soundSet';

// Story panel sounds: a typewriter tick while story text appears (at most 12 per second) and one choice
// blip when a dialogue choice is picked. Nothing plays while sound is off.

const TYPEWRITER: SoundId = 'typewriter';
const CHOICE_SELECT: SoundId = 'choice';
const MIN_TICK_INTERVAL_MS = 1000 / 12;

// Returns tick(): plays the typewriter sound only when sound is on and at least 1000/12 ms have passed
// since the last tick that played. The clock is injected so tests can control time; it defaults to performance.now.
export function createTypewriterTick(
  play: (id: SoundId) => void,
  now: () => number = () => performance.now(),
  soundEnabled: boolean,
): () => void {
  let lastPlayed = -Infinity;
  return () => {
    if (!soundEnabled) return;
    const at = now();
    if (at - lastPlayed < MIN_TICK_INTERVAL_MS) return;
    lastPlayed = at;
    play(TYPEWRITER);
  };
}

// Plays the choice blip once for a picked dialogue choice; silent while sound is off.
export function playChoiceSelect(play: (id: SoundId) => void, soundEnabled: boolean): void {
  if (soundEnabled) play(CHOICE_SELECT);
}
