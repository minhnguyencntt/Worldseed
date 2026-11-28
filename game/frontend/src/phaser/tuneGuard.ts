import type Phaser from 'phaser';
import { useUiStore } from '../store/uiStore';

export const TUNE_KEY = 'audio:tune-bedroom';
// Tune loudness (linear gain) for the room tune.
export const TUNE_VOLUME = 0.5;

// The room tune handle per sound manager, so a handle from an earlier manager is never returned.
const tunes = new WeakMap<Phaser.Sound.BaseSoundManager, Phaser.Sound.BaseSound>();

// Starts the room tune looping on the shared sound manager with one handle only.
// An existing handle is reused and never re-added: a paused handle (after mute) is resumed in place,
// a playing handle is left as is. While sound is muted the handle is paused instead of played.
// A manager lookup that throws or returns nothing counts as no existing sound.
export function startTuneOnce(sound: Phaser.Sound.BaseSoundManager): Phaser.Sound.BaseSound | null {
  const soundEnabled = useUiStore.getState().soundEnabled;
  let tune: Phaser.Sound.BaseSound | null | undefined = tunes.get(sound);
  if (!tune) {
    try {
      tune = sound.get(TUNE_KEY);
    } catch {
      tune = null;
    }
  }
  // Any existing TUNE_KEY instance on this manager is reused before a new one is added.
  if (!tune) {
    try {
      tune = sound.getAll(TUNE_KEY)[0];
    } catch {
      tune = null;
    }
  }
  if (tune && (tune as { pendingRemove?: boolean }).pendingRemove) {
    tunes.delete(sound);
    tune = null;
  }
  // Muted: pause the existing handle if it plays; with no handle yet, add nothing.
  if (!soundEnabled) {
    if (tune) {
      tunes.set(sound, tune);
      if (tune.isPlaying) tune.pause();
    }
    return tune ?? null;
  }
  if (!tune) tune = sound.add(TUNE_KEY, { loop: true, volume: TUNE_VOLUME });
  tunes.set(sound, tune);
  if (tune.isPaused) tune.resume();
  else if (!tune.isPlaying) tune.play({ loop: true, volume: TUNE_VOLUME });
  return tune;
}
