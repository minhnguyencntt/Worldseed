import type { GameState, ObjectDef } from '@game/state/types';
import { scene } from './content';
import { play } from './sfx';

// Flag names come from the bedroom scene object definitions (not string literals): door uses
// persistentState.flag, else openWhenFlag, else the flag its actions set; secret door uses the
// bookshelf persistentState (or openWhenFlag) that the scene toggles for the hidden passage.
function flagFromObject(obj: ObjectDef | undefined): string | undefined {
  if (obj === undefined) return undefined;
  if (obj.persistentState?.flag !== undefined) return obj.persistentState.flag;
  if (obj.openWhenFlag !== undefined) return obj.openWhenFlag;
  return undefined;
}

function doorFlagName(): string {
  const door = scene.objects.find((o) => o.id === 'door');
  const named = flagFromObject(door);
  if (named !== undefined) return named;
  // Bedroom door has neither persistentState nor openWhenFlag; it toggles via set_flag on leave.
  for (const action of door?.actions ?? []) {
    for (const event of action.events) {
      if (event.type === 'set_flag') return event.flag;
    }
  }
  throw new Error('bedroom door has no flag in scene content');
}

function secretDoorFlagName(): string {
  const bookshelf = scene.objects.find((o) => o.id === 'bookshelf');
  const named = flagFromObject(bookshelf);
  if (named !== undefined) return named;
  throw new Error('bedroom secret door flag missing from scene content');
}

const DOOR_FLAG = doorFlagName();
const SECRET_DOOR_FLAG = secretDoorFlagName();

// Door and secret sounds follow the scene flag values before and after any action: open/close when
// the door flag flips, secret-reveal when the secret flag becomes true; unchanged flags play nothing.
export function playDoorSounds(before: GameState, after: GameState, soundEnabled: boolean): void {
  if (!soundEnabled) return;
  const was = before.flags[DOOR_FLAG] === true;
  const now = after.flags[DOOR_FLAG] === true;
  if (!was && now) play('door-open');
  else if (was && !now) play('door-close');

  const secretWas = before.flags[SECRET_DOOR_FLAG] === true;
  const secretNow = after.flags[SECRET_DOOR_FLAG] === true;
  if (!secretWas && secretNow) play('secret-reveal');
}
