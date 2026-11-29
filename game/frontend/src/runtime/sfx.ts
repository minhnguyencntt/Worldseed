import { renderSound, type SoundId } from '../art/audio/soundSet';
import { SAMPLE_RATE } from '../art/audio/synth';
import { useUiStore } from '../store/uiStore';

// Plays one synthesized effect from the sound set. Does nothing where Web Audio is unavailable (tests, SSR) or when sound is off.
let context: AudioContext | null = null;

export function play(id: SoundId): void {
  if (!useUiStore.getState().soundEnabled) return;
  if (typeof AudioContext === 'undefined') return;
  try {
    context ??= new AudioContext();
    const samples = renderSound(id);
    const buffer = context.createBuffer(1, samples.length, SAMPLE_RATE);
    buffer.getChannelData(0).set(samples);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.start();
  } catch {
    // Sound is best effort: a failing audio context must never break gameplay.
  }
}
