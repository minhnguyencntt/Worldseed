import type Phaser from 'phaser';

export const TUNE_KEY = 'audio:tune-bedroom';
// Tune loudness (linear gain) for the room tune.
export const TUNE_VOLUME = 0.5;

// Starts the room tune looping on the shared sound manager with one handle only.
// A playing handle is returned as is. A paused or stopped handle (after mute) is played again in place,
// so the same handle is reused and no second source is ever created for the tune key.
export function startTuneOnce(sound: Phaser.Sound.BaseSoundManager): Phaser.Sound.BaseSound {
  const existing = sound.get(TUNE_KEY);
  if (existing?.isPlaying) return existing;
  const tune = existing ?? sound.add(TUNE_KEY, { loop: true, volume: TUNE_VOLUME });
  tune.play({ loop: true, volume: TUNE_VOLUME });
  return tune;
}
