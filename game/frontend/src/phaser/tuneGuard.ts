import type Phaser from 'phaser';
import { useUiStore } from '../store/uiStore';

export const TUNE_KEY = 'audio:tune-bedroom';
// Tune loudness (linear gain) for the room tune.
export const TUNE_VOLUME = 0.5;

// The one room tune sound per sound manager, so every later call reuses it.
const tunes = new WeakMap<object, Phaser.Sound.BaseSound>();

// Starts the room tune on the shared sound manager, once per manager.
// A stored sound is reused and never re-added: a paused one is resumed when sound is on.
// With no stored sound and sound muted, nothing is added or played.
export function startTuneOnce(sound: Phaser.Sound.BaseSoundManager): Phaser.Sound.BaseSound | null {
  const soundEnabled = useUiStore.getState().soundEnabled;
  const existing = tunes.get(sound);
  if (existing) {
    if (soundEnabled && existing.isPaused) existing.resume();
    return existing;
  }
  if (!soundEnabled) return null;
  const tune = sound.add(TUNE_KEY, { loop: true, volume: TUNE_VOLUME });
  tunes.set(sound, tune);
  tune.play({ loop: true, volume: TUNE_VOLUME });
  return tune;
}

// Mute pauses the stored tune; unmute resumes it, or adds and plays it once when none is stored yet.
// The stored tune is never stopped, destroyed or re-added.
export function setTuneEnabled(sound: Phaser.Sound.BaseSoundManager, enabled: boolean): void {
  const existing = tunes.get(sound);
  if (!enabled) {
    if (existing?.isPlaying) existing.pause();
    return;
  }
  if (existing) {
    if (existing.isPaused) existing.resume();
    return;
  }
  const tune = sound.add(TUNE_KEY, { loop: true, volume: TUNE_VOLUME });
  tunes.set(sound, tune);
  tune.play({ loop: true, volume: TUNE_VOLUME });
}
