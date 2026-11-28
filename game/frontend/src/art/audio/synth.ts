export const SAMPLE_RATE = 22050;

export type Note = {
  wave: 'square' | 'triangle' | 'noise';
  freq: number;
  freqEnd?: number;
  start: number;
  dur: number;
  vol: number;
  duty?: number;
};

const ATTACK_SEC = 0.002;

function envelope(t: number, dur: number): number {
  if (t >= dur) return 0;
  let env = 1;
  if (t < ATTACK_SEC) {
    env = ATTACK_SEC <= 0 ? 1 : t / ATTACK_SEC;
  }
  const releaseStart = dur * 0.7;
  if (t >= releaseStart) {
    const releaseDur = dur - releaseStart;
    env *= releaseDur <= 0 ? 0 : Math.max(0, 1 - (t - releaseStart) / releaseDur);
  }
  return env;
}

function clockLfsr(lfsr: number): number {
  const bit = (lfsr ^ (lfsr >> 1)) & 1;
  return ((lfsr >> 1) | (bit << 14)) & 0x7fff;
}

export function renderNotes(notes: readonly Note[], totalSec: number): Float32Array {
  const n = Math.round(totalSec * SAMPLE_RATE);
  const out = new Float32Array(n);

  for (const note of notes) {
    const duty = note.duty ?? 0.5;
    const freqEnd = note.freqEnd ?? note.freq;
    const startSample = Math.floor(note.start * SAMPLE_RATE);
    const endSample = Math.min(n, Math.floor((note.start + note.dur) * SAMPLE_RATE) + 1);
    let phase = 0;
    let lfsr = 0x7fff;
    let noiseAmp = lfsr & 1 ? 1 : -1;

    for (let i = startSample; i < endSample; i++) {
      const t = i / SAMPLE_RATE - note.start;
      if (t < 0 || t > note.dur) continue;

      const freq = note.freq + (freqEnd - note.freq) * (t / note.dur);
      const env = envelope(t, note.dur);
      let amp = 0;

      if (note.wave === 'noise') {
        phase += freq / SAMPLE_RATE;
        while (phase >= 1) {
          phase -= 1;
          lfsr = clockLfsr(lfsr);
          noiseAmp = lfsr & 1 ? 1 : -1;
        }
        amp = noiseAmp;
      } else {
        phase += freq / SAMPLE_RATE;
        if (phase >= 1) phase -= Math.floor(phase);
        if (note.wave === 'square') {
          amp = phase < duty ? 1 : -1;
        } else {
          amp = 4 * Math.abs(phase - 0.5) - 1;
        }
      }

      out[i] += amp * note.vol * env;
    }
  }

  return out;
}

export function levelSamples(
  s: Float32Array,
  targetRms: number,
  ceiling: number,
): Float32Array {
  const out = new Float32Array(s.length);
  if (s.length === 0) return out;

  let sumSq = 0;
  for (let i = 0; i < s.length; i++) sumSq += s[i] * s[i];
  const rms = Math.sqrt(sumSq / s.length);
  const gain = rms > 0 ? targetRms / rms : 0;

  let peak = 0;
  for (let i = 0; i < s.length; i++) {
    out[i] = s[i] * gain;
    const abs = Math.abs(out[i]);
    if (abs > peak) peak = abs;
  }

  if (peak > ceiling) {
    const down = ceiling / peak;
    for (let i = 0; i < out.length; i++) out[i] *= down;
  }

  return out;
}
