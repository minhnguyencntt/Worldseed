import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SOUND_IDS, renderSound } from '../src/art/audio/soundSet';
import { SAMPLE_RATE } from '../src/art/audio/synth';
import { renderTune } from '../src/art/audio/tune';
import { setTuneEnabled, startTuneOnce, TUNE_KEY } from '../src/phaser/tuneGuard';

function rms(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}

function peak(samples: Float32Array): number {
  let max = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > max) max = abs;
  }
  return max;
}

describe('bedroom tune length and loop seam', () => {
  // Scenario: Given the bedroom tune is rendered
  // When its duration is measured in seconds
  // Then it lasts between 20 and 40 seconds.
  it('length is between 20 and 40 seconds', () => {
    const t = renderTune();
    const seconds = t.length / SAMPLE_RATE;
    expect(seconds).toBeGreaterThanOrEqual(20);
    expect(seconds).toBeLessThanOrEqual(40);
  });

  // Scenario: Given the bedroom tune is rendered
  // When its first and last samples are compared with their neighbours
  // Then each differs from its neighbour by at most 0.01, so the loop has no click.
  it('loops without a click at the seam', () => {
    const t = renderTune();
    expect(Math.abs(t[0] - t[1])).toBeLessThanOrEqual(0.01);
    expect(Math.abs(t[t.length - 1] - t[t.length - 2])).toBeLessThanOrEqual(0.01);
  });
});

describe('tune level', () => {
  // Scenario: Given the bedroom tune and every effect are rendered
  // When their RMS levels are compared
  // Then the tune is quieter than every effect.
  it('is quieter than every effect (RMS)', () => {
    const t = renderTune();
    const tuneRms = rms(t);
    for (const id of SOUND_IDS) {
      expect(tuneRms).toBeLessThan(rms(renderSound(id)));
    }
  });

  // Scenario: Given the bedroom tune is rendered
  // When its peak amplitude is measured
  // Then the peak stays below 0.95 so it does not clip.
  it('does not clip (peak below 0.95)', () => {
    expect(peak(renderTune())).toBeLessThan(0.95);
  });
});

// Fake Phaser sound manager: get/add return one object per key, with play/pause/resume flags and spies.
function createFakeSoundManager() {
  const sounds = new Map<string, FakeTuneSound>();
  const manager = {
    add: vi.fn((key: string) => {
      const sound = createFakeTuneSound(key);
      sounds.set(key, sound);
      return sound;
    }),
    get: vi.fn((key: string) => sounds.get(key)),
  };
  return { manager, sounds };
}

interface FakeTuneSound {
  key: string;
  isPlaying: boolean;
  isPaused: boolean;
  play: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
  resume: ReturnType<typeof vi.fn>;
}

function createFakeTuneSound(key: string): FakeTuneSound {
  const sound: FakeTuneSound = {
    key,
    isPlaying: false,
    isPaused: false,
    play: vi.fn(() => {
      sound.isPlaying = true;
      sound.isPaused = false;
      return sound;
    }),
    pause: vi.fn(() => {
      sound.isPlaying = false;
      sound.isPaused = true;
    }),
    resume: vi.fn(() => {
      sound.isPlaying = true;
      sound.isPaused = false;
    }),
  };
  return sound;
}

describe('one tune instance after BEGIN, Start over and mute', () => {
  beforeEach(() => {
    setTuneEnabled(true);
  });

  // Scenario: Given sound is on and no tune exists yet
  // When the start path runs three times, then sound is muted, then sound is unmuted
  // Then the fake manager adds exactly one tune-bedroom instance, pauses it once and resumes it once.
  it('keeps one tune-bedroom instance: add once, pause once, resume once', () => {
    const { manager, sounds } = createFakeSoundManager();

    startTuneOnce(manager as never);
    startTuneOnce(manager as never);
    startTuneOnce(manager as never);
    setTuneEnabled(false);
    setTuneEnabled(true);

    expect(manager.add).toHaveBeenCalledTimes(1);
    expect(manager.add).toHaveBeenCalledWith(TUNE_KEY, expect.objectContaining({ loop: true }));
    const tune = sounds.get(TUNE_KEY);
    expect(tune).toBeDefined();
    expect(tune?.pause).toHaveBeenCalledTimes(1);
    expect(tune?.resume).toHaveBeenCalledTimes(1);
  });
});
