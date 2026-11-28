import type { SoundId } from '../art/audio/soundSet';
import { play } from './sfx';

// Start-over sound: plays once when the player confirms Start over. Silent while sound is muted (checked inside sfx play).
const START_OVER: SoundId = 'start-over';

export function playStartOver(): void {
  play(START_OVER);
}
