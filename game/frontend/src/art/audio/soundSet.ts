import { levelSamples, renderNotes, type Note } from './synth';

export const SOUND_IDS = [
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
] as const;

export type SoundId = (typeof SOUND_IDS)[number];

export const EFFECT_TARGET_RMS = 0.2;
export const EFFECT_PEAK_CEILING = 0.9;

type EffectDef = { notes: Note[]; totalSec: number };

const EFFECTS: Record<SoundId, EffectDef> = {
  'step-a': {
    totalSec: 0.12,
    notes: [
      { wave: 'triangle', freq: 180, start: 0, dur: 0.1, vol: 0.7 },
      { wave: 'noise', freq: 800, start: 0, dur: 0.025, vol: 0.35 },
    ],
  },
  'step-b': {
    totalSec: 0.12,
    notes: [
      { wave: 'triangle', freq: 140, start: 0, dur: 0.1, vol: 0.7 },
      { wave: 'noise', freq: 700, start: 0, dur: 0.025, vol: 0.35 },
    ],
  },
  hover: {
    totalSec: 0.04,
    notes: [{ wave: 'square', freq: 1200, start: 0, dur: 0.02, vol: 0.5 }],
  },
  click: {
    totalSec: 0.05,
    notes: [{ wave: 'square', freq: 700, start: 0, dur: 0.03, vol: 0.6 }],
  },
  'menu-open': {
    totalSec: 0.12,
    notes: [{ wave: 'square', freq: 500, freqEnd: 800, start: 0, dur: 0.1, vol: 0.55 }],
  },
  'menu-close': {
    totalSec: 0.12,
    notes: [{ wave: 'square', freq: 800, freqEnd: 500, start: 0, dur: 0.1, vol: 0.55 }],
  },
  inspect: {
    totalSec: 0.22,
    notes: [{ wave: 'square', freq: 600, freqEnd: 1400, start: 0, dur: 0.2, vol: 0.55 }],
  },
  push: {
    totalSec: 0.28,
    notes: [
      { wave: 'triangle', freq: 120, freqEnd: 60, start: 0, dur: 0.25, vol: 0.75 },
      { wave: 'noise', freq: 400, freqEnd: 80, start: 0, dur: 0.25, vol: 0.4 },
    ],
  },
  search: {
    totalSec: 0.36,
    notes: [
      { wave: 'noise', freq: 900, start: 0, dur: 0.05, vol: 0.55 },
      { wave: 'noise', freq: 700, start: 0.1, dur: 0.05, vol: 0.55 },
      { wave: 'noise', freq: 1100, start: 0.2, dur: 0.05, vol: 0.55 },
    ],
  },
  leave: {
    totalSec: 0.22,
    notes: [{ wave: 'square', freq: 900, freqEnd: 300, start: 0, dur: 0.2, vol: 0.55 }],
  },
  pickup: {
    totalSec: 0.24,
    notes: [
      { wave: 'square', freq: 440, start: 0, dur: 0.07, vol: 0.55 },
      { wave: 'square', freq: 554, start: 0.07, dur: 0.07, vol: 0.55 },
      { wave: 'square', freq: 659, start: 0.14, dur: 0.08, vol: 0.55 },
    ],
  },
  'nothing-found': {
    totalSec: 0.28,
    notes: [{ wave: 'square', freq: 200, start: 0, dur: 0.25, vol: 0.2 }],
  },
  'door-open': {
    totalSec: 0.28,
    notes: [
      { wave: 'triangle', freq: 220, freqEnd: 330, start: 0, dur: 0.25, vol: 0.65 },
      { wave: 'noise', freq: 500, start: 0.02, dur: 0.08, vol: 0.3 },
    ],
  },
  'door-close': {
    totalSec: 0.28,
    notes: [
      { wave: 'triangle', freq: 330, freqEnd: 180, start: 0, dur: 0.25, vol: 0.65 },
      { wave: 'noise', freq: 500, start: 0.02, dur: 0.08, vol: 0.3 },
    ],
  },
  'secret-reveal': {
    totalSec: 0.4,
    notes: [
      { wave: 'square', freq: 330, start: 0, dur: 0.06, vol: 0.5 },
      { wave: 'square', freq: 392, start: 0.06, dur: 0.06, vol: 0.5 },
      { wave: 'square', freq: 494, start: 0.12, dur: 0.06, vol: 0.5 },
      { wave: 'square', freq: 587, start: 0.18, dur: 0.06, vol: 0.5 },
      { wave: 'square', freq: 740, start: 0.24, dur: 0.1, vol: 0.55 },
    ],
  },
  typewriter: {
    totalSec: 0.04,
    notes: [{ wave: 'noise', freq: 2000, start: 0, dur: 0.02, vol: 0.6 }],
  },
  choice: {
    totalSec: 0.08,
    notes: [{ wave: 'square', freq: 880, start: 0, dur: 0.06, vol: 0.55 }],
  },
  'start-over': {
    totalSec: 0.3,
    notes: [
      { wave: 'square', freq: 440, start: 0, dur: 0.08, vol: 0.55 },
      { wave: 'square', freq: 330, start: 0.09, dur: 0.08, vol: 0.55 },
      { wave: 'square', freq: 220, start: 0.18, dur: 0.1, vol: 0.55 },
    ],
  },
};

export function renderSound(id: SoundId): Float32Array {
  const effect = EFFECTS[id];
  const samples = renderNotes(effect.notes, effect.totalSec);
  return levelSamples(samples, EFFECT_TARGET_RMS, EFFECT_PEAK_CEILING);
}
