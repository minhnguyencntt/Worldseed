import { play } from './sfx';

// Start-over sound: plays once when the player confirms Start over. sfx.play stays silent while sound is off.
export function playStartOver(): void {
  play('start-over');
}
