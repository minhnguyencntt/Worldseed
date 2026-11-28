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

// Resolved on each call (not at module load) and never throws: when the scene has no such flag, it returns undefined.
function doorFlagName(): string | undefined {
  const door = scene.objects.find((o) => o.id === 'door');
  const named = flagFromObject(door);
  if (named !== undefined) return named;
  // Bedroom door has neither persistentState nor openWhenFlag; it toggles via set_flag on leave.
  for (const action of door?.actions ?? []) {
    for (const event of action.events) {
      if (event.type === 'set_flag') return event.flag;
    }
  }
  return undefined;
}

function secretDoorFlagName(): string | undefined {
  const bookshelf = scene.objects.find((o) => o.id === 'bookshelf');
  return flagFromObject(bookshelf);
}

// Door and secret sounds follow the scene flag values before and after any action: open/close when
// the door flag flips, secret-reveal when the secret flag becomes true; unchanged flags play nothing.
// A flag missing from the scene content skips its sound.
export function playDoorSounds(before: GameState, after: GameState, soundEnabled: boolean): void {
  if (!soundEnabled) return;
  const doorFlag = doorFlagName();
  if (doorFlag !== undefined) {
    const was = before.flags[doorFlag] === true;
    const now = after.flags[doorFlag] === true;
    if (!was && now) play('door-open');
    else if (was && !now) play('door-close');
  }

  const secretFlag = secretDoorFlagName();
  if (secretFlag !== undefined) {
    const secretWas = before.flags[secretFlag] === true;
    const secretNow = after.flags[secretFlag] === true;
    if (!secretWas && secretNow) play('secret-reveal');
  }
}
