import type { GameState } from '@game/state/types';
import { play } from './sfx';

// Door sounds follow the bedroom door_unlocked flag, not an action id: a door that opens or closes
// through any action plays its sound once, and an unchanged flag plays nothing.
export function playDoorSounds(before: GameState, after: GameState): void {
  const was = before.flags.door_unlocked === true;
  const now = after.flags.door_unlocked === true;
  if (!was && now) play('door-open');
  else if (was && !now) play('door-close');
}
