import { storySoundGate } from './storySounds';

// Start-over sound: plays once when the player confirms Start over. Silent while muted (gate).
export function playStartOver(): void {
  storySoundGate.play('start-over');
}
