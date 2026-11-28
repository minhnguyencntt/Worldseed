import { levelSamples, renderNotes, type Note } from './synth';

export const TUNE_ID = 'bedroom';
export const TUNE_BPM = 120;
export const TUNE_BARS = 12;
export const TUNE_TARGET_RMS = 0.07;

const TUNE_PEAK_CEILING = 0.9;
const BAR_SEC = (4 * 60) / TUNE_BPM;
const BEAT_SEC = 60 / TUNE_BPM;
const BASS_DUR = 0.9;
const LEAD_DUR = 0.45;
const SILENT_TAIL_SAMPLES = 220;

type ChordBar = {
  bassFreq: number;
  lead: readonly number[];
};

// Four-bar chord loop: C, Am, F, G (C major pentatonic feel).
// Bass is the chord root one octave below the lead register.
const CHORD_LOOP: readonly ChordBar[] = [
  { bassFreq: 130.81, lead: [523.25, 587.33, 659.25, 783.99] }, // C: C D E G
  { bassFreq: 110.0, lead: [440.0, 523.25, 587.33, 783.99] }, // Am: A C D G
  { bassFreq: 87.31, lead: [349.23, 392.0, 440.0, 523.25] }, // F: F G A C
  { bassFreq: 98.0, lead: [392.0, 440.0, 493.88, 587.33] }, // G: G A B D
];

// Lead plays four quarter notes per bar, picking pool indices in this order.
const LEAD_PATTERN = [0, 2, 1, 3] as const;

function buildNotes(): Note[] {
  const notes: Note[] = [];
  for (let bar = 0; bar < TUNE_BARS; bar++) {
    const chord = CHORD_LOOP[bar % CHORD_LOOP.length];
    const barStart = bar * BAR_SEC;

    for (const beat of [0, 2]) {
      notes.push({
        wave: 'triangle',
        freq: chord.bassFreq,
        start: barStart + beat * BEAT_SEC,
        dur: BASS_DUR,
        vol: 0.5,
      });
    }

    for (let q = 0; q < 4; q++) {
      notes.push({
        wave: 'square',
        freq: chord.lead[LEAD_PATTERN[q]],
        start: barStart + q * BEAT_SEC,
        dur: LEAD_DUR,
        vol: 0.4,
        duty: 0.25,
      });
    }
  }
  return notes;
}

export function renderTune(): Float32Array {
  const samples = renderNotes(buildNotes(), TUNE_BARS * 4 * 60 / TUNE_BPM);

  samples[0] = 0;
  samples.fill(0, samples.length - SILENT_TAIL_SAMPLES);

  return levelSamples(samples, TUNE_TARGET_RMS, TUNE_PEAK_CEILING);
}
