import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * playCrow() plays a short synthesised crow call made with Web Audio.
 * The audio context is created lazily, on the first play call (which follows a player tap),
 * and a play call made while the crow is still sounding does not start a second sound.
 */

class FakeAudioParam {
  value = 0;
  setValueAtTime = vi.fn();
  linearRampToValueAtTime = vi.fn();
  exponentialRampToValueAtTime = vi.fn();
}

class FakeNode {
  connect = vi.fn();
  disconnect = vi.fn();
}

class FakeOscillator extends FakeNode {
  type = 'sine';
  frequency = new FakeAudioParam();
  start = vi.fn();
  stop = vi.fn();
  onended: (() => void) | null = null;
}

class FakeGain extends FakeNode {
  gain = new FakeAudioParam();
}

let contexts: FakeAudioContext[] = [];

class FakeAudioContext {
  currentTime = 0;
  state: 'running' | 'suspended' | 'closed' = 'running';
  destination = new FakeNode();
  oscillators: FakeOscillator[] = [];
  createOscillator = vi.fn(() => {
    const osc = new FakeOscillator();
    this.oscillators.push(osc);
    return osc;
  });
  createGain = vi.fn(() => new FakeGain());
  resume = vi.fn(() => Promise.resolve());
  close = vi.fn(() => Promise.resolve());

  constructor() {
    contexts.push(this);
  }
}

describe('playCrow', () => {
  beforeEach(() => {
    contexts = [];
    vi.resetModules();
    vi.stubGlobal('AudioContext', FakeAudioContext);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates no audio context before the first play call', async () => {
    await import('./crowSound');
    expect(contexts).toHaveLength(0);
  });

  it('starts only one sound when play is called twice in a row', async () => {
    const countStarts = () =>
      contexts.reduce(
        (total, ctx) => total + ctx.oscillators.reduce((sum, osc) => sum + osc.start.mock.calls.length, 0),
        0,
      );

    // Baseline: how many starts one single play makes.
    const single = await import('./crowSound');
    single.playCrow();
    const startsForOneCall = countStarts();
    expect(startsForOneCall).toBeGreaterThan(0);

    // Fresh module state: two back-to-back plays must start the same as one.
    contexts = [];
    vi.resetModules();
    const { playCrow } = await import('./crowSound');
    playCrow();
    playCrow();
    expect(countStarts()).toBe(startsForOneCall);
  });
});
