import { describe, expect, it } from 'vitest';
import {
  EFFECT_PEAK_CEILING,
  EFFECT_TARGET_RMS,
  SOUND_IDS,
  renderSound,
  type SoundId,
} from '../src/art/audio/soundSet';
import { SAMPLE_RATE } from '../src/art/audio/synth';

const INTENT_IDS: SoundId[] = [
  'step-a',
  'step-b',
  'hover',
  'click',
  'menu-open',
  'menu-close',
  'inspect',
  'push',
  'search',
  'leave',
  'pickup',
  'nothing-found',
  'door-open',
  'door-close',
  'secret-reveal',
  'typewriter',
  'choice',
  'start-over',
];

/** Dominant frequency estimate: zero crossings per second, halved (two crossings per cycle). */
function domFreq(samples: Float32Array): number {
  let crossings = 0;
  for (let i = 1; i < samples.length; i++) {
    if (samples[i - 1] < 0 !== samples[i] < 0) crossings++;
  }
  const seconds = samples.length / SAMPLE_RATE;
  return crossings / (2 * seconds);
}

function rms(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}

function maxAbs(samples: Float32Array): number {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  return peak;
}

function quarters(samples: Float32Array): [Float32Array, Float32Array] {
  const q = Math.floor(samples.length / 4);
  return [samples.subarray(0, q), samples.subarray(samples.length - q)];
}

describe('soundSet ids and duration', () => {
  it('defines exactly the 18 ids', () => {
    expect([...SOUND_IDS].sort()).toEqual([...INTENT_IDS].sort());
  });

  it('renders distinct sounds that are each shorter than 0.6 s', () => {
    const rendered = SOUND_IDS.map((id) => renderSound(id));

    for (const samples of rendered) {
      expect(samples.length / SAMPLE_RATE).toBeLessThan(0.6);
    }

    const keys = rendered.map((samples) => samples.join(','));
    expect(new Set(keys).size).toBe(SOUND_IDS.length);
  });
});

describe('frequency shape', () => {
  it('gives step-b a different dominant frequency from step-a', () => {
    expect(domFreq(renderSound('step-b'))).not.toBe(domFreq(renderSound('step-a')));
  });

  it('rises for inspect: last quarter has a higher dominant frequency than the first', () => {
    const [first, last] = quarters(renderSound('inspect'));
    expect(domFreq(last)).toBeGreaterThan(domFreq(first));
  });

  it('falls for leave: last quarter has a lower dominant frequency than the first', () => {
    const [first, last] = quarters(renderSound('leave'));
    expect(domFreq(last)).toBeLessThan(domFreq(first));
  });

  it('starts push below 200 Hz in its first 40 ms', () => {
    const first40ms = renderSound('push').subarray(0, Math.round(0.04 * SAMPLE_RATE));
    expect(domFreq(first40ms)).toBeLessThan(200);
  });
});

describe('levels', () => {
  it('keeps every effect peak below 0.95', () => {
    for (const id of SOUND_IDS) {
      expect(maxAbs(renderSound(id)), id).toBeLessThan(0.95);
    }
  });

  it('levels every effect RMS to the target, with loudest at most 2x quietest', () => {
    const rmsValues = SOUND_IDS.map((id) => ({ id, value: rms(renderSound(id)) }));
    const values = rmsValues.map((entry) => entry.value);
    const loudest = Math.max(...values);
    const quietest = Math.min(...values);

    expect(loudest / quietest).toBeLessThanOrEqual(2);
    for (const { id, value } of rmsValues) {
      expect(Math.abs(value - EFFECT_TARGET_RMS), id).toBeLessThan(0.1);
    }
    expect(EFFECT_PEAK_CEILING).toBeLessThan(0.95);
  });
});
