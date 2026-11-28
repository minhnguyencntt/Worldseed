import type Phaser from 'phaser';
import { useUiStore } from '../store/uiStore';

export const TUNE_KEY = 'audio:tune-bedroom';
// Tune loudness (linear gain) for the room tune.
export const TUNE_VOLUME = 0.5;

// The tune handle started by startTuneOnce. Kept here so a repeat call does not depend on a manager lookup.
let handle: Phaser.Sound.BaseSound | null = null;

// Starts the room tune looping on the shared sound manager with one handle only.
// An existing handle is reused and never re-added: a paused handle (after mute) is resumed in place,
// a playing handle is left as is. While sound is muted the handle is paused instead of played.
// A manager lookup that throws or returns nothing counts as no existing sound.
export function startTuneOnce(sound: Phaser.Sound.BaseSoundManager): Phaser.Sound.BaseSound {
  let existing: Phaser.Sound.BaseSound | null;
  try {
    existing = handle ?? sound.get(TUNE_KEY) ?? null;
  } catch {
    existing = null;
  }
  if (existing?.pendingRemove) existing = null;
  let tune: Phaser.Sound.BaseSound;
  if (existing) {
    tune = existing;
  } else {
    tune = sound.add(TUNE_KEY, { loop: true, volume: TUNE_VOLUME });
    handle = tune;
  }
  if (!useUiStore.getState().soundEnabled) {
    if (tune.isPlaying) tune.pause();
    return tune;
  }
  if (tune.isPaused) tune.resume();
  else if (!tune.isPlaying) tune.play({ loop: true, volume: TUNE_VOLUME });
  return tune;
}
