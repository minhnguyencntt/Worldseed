import type Phaser from 'phaser';

export const TUNE_KEY = 'audio:tune-bedroom';
// Tune loudness (linear gain) for the room tune.
export const TUNE_VOLUME = 0.5;

// The one room tune sound per sound manager, so every later call reuses it.
const tunes = new WeakMap<object, Phaser.Sound.BaseSound>();
// Sound managers that have a stored tune, so a mute can pause each of their tunes.
const managers = new Set<Phaser.Sound.BaseSoundManager>();
// Sound flag, set only through setTuneEnabled (uiStore keeps it in step with soundEnabled).
let tuneEnabled = true;

// Starts the room tune on the shared sound manager, once per manager.
// A stored sound is reused and never re-added: a paused one is resumed when sound is on.
// With no stored sound and sound muted, nothing is added or played.
export function startTuneOnce(sound: Phaser.Sound.BaseSoundManager): Phaser.Sound.BaseSound | null {
  const existing = tunes.get(sound);
  if (existing) {
    if (tuneEnabled && existing.isPaused) existing.resume();
    return existing;
  }
  if (!tuneEnabled) return null;
  const tune = sound.add(TUNE_KEY, { loop: true, volume: TUNE_VOLUME });
  tunes.set(sound, tune);
  managers.add(sound);
  tune.play({ loop: true, volume: TUNE_VOLUME });
  return tune;
}

// Mute pauses every stored tune; unmute resumes them. Nothing is added here: startTuneOnce adds the tune when none is stored yet.
// A stored tune is never stopped, destroyed or re-added.
export function setTuneEnabled(enabled: boolean): void {
  tuneEnabled = enabled;
  for (const sound of managers) {
    const existing = tunes.get(sound);
    if (!existing) continue;
    if (!enabled) {
      if (existing.isPlaying) existing.pause();
    } else if (existing.isPaused) {
      existing.resume();
    }
  }
}
