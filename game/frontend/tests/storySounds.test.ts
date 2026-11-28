import { describe, expect, it, vi } from 'vitest';
import { createTypewriterTick, playChoiceSelect } from '../src/components/storySounds';

// The play function stands in for the Web Audio effect player (external dependency), so the tests only
// observe which manifest sound ids are requested. The rate limiter and choice helper are real code.
// Clock: an injected fake now() that the test advances, so no real timers are involved.

describe('story panel typewriter tick (rate-limited to 12 per second)', () => {
  it('plays at most 12 ticks when 100 ticks arrive 10 ms apart over one second', () => {
    const play = vi.fn();
    let fakeNow = 0;
    const tick = createTypewriterTick(play, () => fakeNow, true);

    for (let i = 0; i < 100; i += 1) {
      tick();
      fakeNow += 10;
    }

    expect(play.mock.calls.length).toBeGreaterThan(0);
    expect(play.mock.calls.length).toBeLessThanOrEqual(12);
    expect(play.mock.calls.every(([id]) => id === 'typewriter')).toBe(true);
  });

  it('plays the typewriter sound once for a tick outside any rate-limit window', () => {
    const play = vi.fn();
    let fakeNow = 5000;
    const tick = createTypewriterTick(play, () => fakeNow, true);

    tick();

    expect(play).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledWith('typewriter');
  });

  it('does not play a second tick that arrives inside the 1000/12 ms interval', () => {
    const play = vi.fn();
    let fakeNow = 0;
    const tick = createTypewriterTick(play, () => fakeNow, true);

    tick();
    fakeNow += 50;
    tick();

    expect(play).toHaveBeenCalledTimes(1);
  });

  it('is silent for every tick while sound is off', () => {
    const play = vi.fn();
    let fakeNow = 0;
    const tick = createTypewriterTick(play, () => fakeNow, false);

    for (let i = 0; i < 100; i += 1) {
      tick();
      fakeNow += 10;
    }

    expect(play).not.toHaveBeenCalled();
  });
});

describe('dialogue choice pick blip', () => {
  it('plays the choice manifest sound exactly once when a choice is picked', () => {
    const play = vi.fn();

    playChoiceSelect(play, true);

    expect(play).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledWith('choice');
  });

  it('plays nothing when a choice is picked while sound is off', () => {
    const play = vi.fn();

    playChoiceSelect(play, false);

    expect(play).not.toHaveBeenCalled();
  });
});
