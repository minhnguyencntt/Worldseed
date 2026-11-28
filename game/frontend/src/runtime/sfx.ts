import { renderSound, type SoundId } from '../art/audio/soundSet';
import { SAMPLE_RATE } from '../art/audio/synth';

// Plays one synthesized effect from the sound set. Does nothing where Web Audio is unavailable (tests, SSR).
let context: AudioContext | null = null;

export function play(id: SoundId): void {
  if (typeof AudioContext === 'undefined') return;
  context ??= new AudioContext();
  const samples = renderSound(id);
  const buffer = context.createBuffer(1, samples.length, SAMPLE_RATE);
  buffer.getChannelData(0).set(samples);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.start();
}
