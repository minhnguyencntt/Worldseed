import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTypewriterTick, playChoiceSelect } from '../src/components/storySounds';
import { play as sfxPlay } from '../src/runtime/sfx';

// The runtime sfx module drives Web Audio, which is an external dependency: it is mocked here.
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));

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

describe('typewriter tick throttle (mocked sfx module, injected clock)', () => {
  beforeEach(() => {
    vi.mocked(sfxPlay).mockClear();
  });

  it('plays at most 12 typewriter sounds for 40 ticks spaced 10 ms apart, and at least once', () => {
    let fakeNow = 0;
    const tick = createTypewriterTick(sfxPlay, () => fakeNow, true);

    for (let i = 0; i < 40; i += 1) {
      tick();
      fakeNow += 10;
    }

    const typewriterCalls = vi.mocked(sfxPlay).mock.calls.filter(([id]) => id === 'typewriter');
    expect(typewriterCalls.length).toBeGreaterThanOrEqual(1);
    expect(typewriterCalls.length).toBeLessThanOrEqual(12);
  });

  it('plays the typewriter sound again for a tick arriving 1000 ms after the burst', () => {
    let fakeNow = 0;
    const tick = createTypewriterTick(sfxPlay, () => fakeNow, true);

    for (let i = 0; i < 40; i += 1) {
      tick();
      fakeNow += 10;
    }
    const callsAfterBurst = vi.mocked(sfxPlay).mock.calls.length;

    fakeNow += 1000;
    tick();

    expect(vi.mocked(sfxPlay).mock.calls.length).toBe(callsAfterBurst + 1);
    expect(vi.mocked(sfxPlay).mock.calls[callsAfterBurst]).toEqual(['typewriter']);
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
