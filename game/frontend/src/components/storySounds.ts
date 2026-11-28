import type { SoundId } from '../art/audio/soundSet';
import { play as sfxPlay } from '../runtime/sfx';
import { createSoundGate, storySoundGate } from '../runtime/storySounds';

// Story panel sounds: a typewriter tick while story text appears (at most 12 per second) and one choice
// blip when a dialogue choice is picked. Nothing plays while sound is off.

const TYPEWRITER: SoundId = 'typewriter';
const CHOICE_SELECT: SoundId = 'choice';

// Returns tick(): plays typewriter via runtime/sfx only when storySoundGate allows it and soundEnabled
// is true. Injected play/now build a matching local gate so tests can drive a fake clock.
export function createTypewriterTick(
  play: (id: SoundId) => void = sfxPlay,
  now: () => number = () => performance.now(),
  soundEnabled: boolean = true,
): () => void {
  if (play !== sfxPlay) {
    const gate = createSoundGate(play, () => soundEnabled, now);
    return () => {
      gate.typewriter(TYPEWRITER);
    };
  }
  return () => {
    if (!soundEnabled) return;
    storySoundGate.typewriter(TYPEWRITER);
  };
}

// Plays the choice blip once for a picked dialogue choice; silent while sound is off.
export function playChoiceSelect(
  play: (id: SoundId) => void = sfxPlay,
  soundEnabled: boolean = true,
): void {
  if (soundEnabled) play(CHOICE_SELECT);
}
