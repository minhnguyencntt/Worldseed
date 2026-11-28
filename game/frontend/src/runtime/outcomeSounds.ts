import type { GameEvent } from '@game/state/types';
import type { SoundId } from '../art/audio/soundSet';
import { manifest } from './content';

// Outcome sounds: pickup on add_item, nothing-found when an action changes nothing, secret reveal when the
// secret door flag becomes true. Each plays once per outcome and nothing plays while muted.
// Sound ids come from the world manifest audio list: a sound is played only when its manifest id
// (audio:sfx-<sound>) is present there.
const MANIFEST_AUDIO_IDS = new Set(
  manifest.assets.filter((asset) => asset.type === 'audio').map((asset) => asset.id),
);

const PICKUP: SoundId = 'pickup';
const NOTHING_FOUND: SoundId = 'nothing-found';
const SECRET_REVEAL: SoundId = 'secret-reveal';
const SECRET_DOOR_FLAG = 'secret_door_open';

function inManifest(sound: SoundId): boolean {
  return MANIFEST_AUDIO_IDS.has(`audio:sfx-${sound}`);
}

// Events that change game state (anything except dialogue and text output).
const STATE_CHANGING: ReadonlySet<GameEvent['type']> = new Set([
  'set_flag',
  'add_item',
  'remove_item',
  'discover',
  'goto_scene',
]);

export function playOutcomeSounds(
  events: GameEvent[],
  play: (id: SoundId) => void,
  soundEnabled: boolean,
): void {
  if (!soundEnabled) return;

  for (const e of events) {
    if (e.type === 'add_item' && inManifest(PICKUP)) play(PICKUP);
    if (e.type === 'set_flag' && e.flag === SECRET_DOOR_FLAG && e.value === true && inManifest(SECRET_REVEAL)) {
      play(SECRET_REVEAL);
    }
  }

  const changesSomething = events.some((e) => STATE_CHANGING.has(e.type));
  if (!changesSomething && inManifest(NOTHING_FOUND)) play(NOTHING_FOUND);
}
