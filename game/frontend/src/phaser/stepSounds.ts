import type { SoundId } from '../art/audio/soundSet';
import { useUiStore } from '../store/uiStore';
import { play } from '../runtime/sfx';

// Walking time per footstep: the 28 px step distance at the 60 px/s walk speed used in boyWalk.ts.
export const STEP_INTERVAL_S = 28 / 60;

export interface Stepper {
  /** Accumulate walking time; plays the next step sound once per whole STEP_INTERVAL_S. */
  advance(dtSeconds: number): void;
  /** Drop accumulated time and restart the alternation at step-a. */
  reset(): void;
  /** Same as advance (spec name for walking time). */
  tick(dtSeconds: number): void;
  /** Same as reset (spec name for arrival and cancel). */
  stop(): void;
}

// Footstep alternation: each whole STEP_INTERVAL_S of accumulated walking time plays the next step sound, and reset() restarts at step-a.
// Plays go through runtime/sfx play; while sound is off nothing is played.
export function createStepper(): Stepper {
  let acc = 0;
  let next: SoundId = 'step-a';
  const muted = (): boolean => !useUiStore.getState().soundEnabled;
  const advance = (dtSeconds: number): void => {
    acc += dtSeconds;
    while (acc >= STEP_INTERVAL_S) {
      acc -= STEP_INTERVAL_S;
      if (!muted()) play(next);
      next = next === 'step-a' ? 'step-b' : 'step-a';
    }
  };
  const reset = (): void => {
    acc = 0;
    next = 'step-a';
  };
  return { advance, reset, tick: advance, stop: reset };
}
