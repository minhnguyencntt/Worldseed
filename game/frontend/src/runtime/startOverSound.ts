import type { SoundId } from '../art/audio/soundSet';

// Start-over sound: plays once when the player confirms Start over. Silent while sound is muted.
const START_OVER: SoundId = 'start-over';

export function playStartOver(play: (id: SoundId) => void, soundEnabled: boolean): void {
  if (soundEnabled) play(START_OVER);
}
