import type { SoundId } from '../art/audio/soundSet';
import { play } from '../runtime/sfx';

// Walking time per footstep: the 28 px step distance at the 60 px/s walk speed used in boyWalk.ts.
export const STEP_INTERVAL_S = 28 / 60;

export interface Stepper { advance(dtSeconds: number): void; reset(): void }

// Footstep alternation: each whole STEP_INTERVAL_S of accumulated walking time plays the next step sound, and reset() restarts at step-a.
// Plays go through runtime/sfx play, which does nothing while sound is off.
export function createStepper(): Stepper {
  let elapsed = 0;
  let next: SoundId = 'step-a';
  return {
    advance(dtSeconds: number): void {
      elapsed += dtSeconds;
      while (elapsed >= STEP_INTERVAL_S) {
        elapsed -= STEP_INTERVAL_S;
        play(next);
        next = next === 'step-a' ? 'step-b' : 'step-a';
      }
    },
    reset(): void {
      elapsed = 0;
      next = 'step-a';
    },
  };
}
