import type { AnimationDef } from '@game/assets/manifest';

// Canonical boy sheet clips. Frame indices match the character:boy-sheet manifest entry.
export const BOY_ANIMATION_CLIPS: Record<'walk-left' | 'walk-right' | 'idle' | 'interact', AnimationDef['frames']> = {
  'walk-left': [6, 7, 8, 9],
  'walk-right': [2, 3, 4, 5],
  idle: [0, 1],
  interact: [10, 11, 12],
};
