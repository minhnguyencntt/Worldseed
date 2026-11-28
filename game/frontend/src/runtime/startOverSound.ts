import { useUiStore } from '../store/uiStore';
import { play } from './sfx';

// Start-over sound: plays once when the player confirms Start over. It checks mute itself and does not rely on sfx.play for that.
export function playStartOver(): void {
  if (!useUiStore.getState().soundEnabled) return;
  play('start-over');
}
