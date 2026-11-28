import type { SoundId } from '../art/audio/soundSet';

// Footstep alternation: each step() plays the other step sound, and stop() resets so the next step is step-a.
export interface Stepper {
  step(): void;
  stop(): void;
}

// Builds a stepper that plays through play only while isEnabled returns true; the alternation still advances while muted.
export function createStepper(play: (id: SoundId) => void, isEnabled: () => boolean): Stepper {
  let next: 'step-a' | 'step-b' = 'step-a';
  return {
    step(): void {
      const id = next;
      next = id === 'step-a' ? 'step-b' : 'step-a';
      if (isEnabled()) play(id);
    },
    stop(): void {
      next = 'step-a';
    },
  };
}
