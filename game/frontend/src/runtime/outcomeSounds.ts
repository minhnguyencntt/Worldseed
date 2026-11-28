import type { GameState } from '@game/state/types';
import type { SoundId } from '../art/audio/soundSet';
import { manifest } from './content';

// Outcome sounds: pickup when inventory gains an id, nothing-found only for a ran search that
// added nothing. Each plays once per outcome and nothing plays while muted.
// Sound ids come from the world manifest audio list: a sound is played only when its manifest id
// (audio:sfx-<sound>) is present there.
const MANIFEST_AUDIO_IDS = new Set(
  manifest.assets.filter((asset) => asset.type === 'audio').map((asset) => asset.id),
);

const PICKUP: SoundId = 'pickup';
const NOTHING_FOUND: SoundId = 'nothing-found';

function inManifest(sound: SoundId): boolean {
  return MANIFEST_AUDIO_IDS.has(`audio:sfx-${sound}`);
}

export function playOutcomeSounds(
  before: GameState,
  after: GameState,
  actionId: string,
  ran: boolean,
  play: (id: SoundId) => void,
  soundEnabled: boolean,
): void {
  if (!soundEnabled) return;

  const beforeIds = new Set(before.inventory);
  const gained = after.inventory.some((id) => !beforeIds.has(id));
  if (gained && inManifest(PICKUP)) play(PICKUP);
  if (actionId === 'search' && ran && !gained && inManifest(NOTHING_FOUND)) play(NOTHING_FOUND);
}
