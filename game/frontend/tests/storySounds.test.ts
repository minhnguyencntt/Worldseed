import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTypewriterTick, playChoiceSelect } from '../src/components/storySounds';
import { chooseOption } from '../src/runtime/chooseOption';
import { useGameStore } from '../src/store/gameStore';
import { useUiStore } from '../src/store/uiStore';
import { play as sfxPlay } from '../src/runtime/sfx';

// The runtime sfx module drives Web Audio, which is an external dependency: it is mocked here.
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));

// The scene is replaced with one DialogueNode so the store's activeDialogue pointer selects it.
vi.mock('../src/runtime/content', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/runtime/content')>();
  return {
    ...actual,
    scene: {
      ...actual.scene,
      dialogue: [
        {
          id: 'n1',
          speaker: 'Mum',
          text: 'What will you do?',
          choices: [{ text: 'Open the box' }, { text: 'Ignore it' }],
        },
      ],
    },
  };
});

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

describe('typewriter caps at 12 per second (fake clock, mocked sfx module)', () => {
  let performanceNowSpy: ReturnType<typeof vi.spyOn> | undefined;

  beforeEach(() => {
    vi.mocked(sfxPlay).mockClear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    performanceNowSpy?.mockRestore();
    performanceNowSpy = undefined;
    vi.useRealTimers();
  });

  it('typewriter caps at 12 per second: given 40 ticks 10 ms apart, then at most 12 and at least 1 typewriter sounds play', () => {
    // Given the performance clock is the fake clock, advanced by the test
    let fakeNow = 0;
    performanceNowSpy = vi.spyOn(performance, 'now').mockImplementation(() => fakeNow);
    const tick = createTypewriterTick(sfxPlay, undefined, true);

    // When 40 ticks arrive 10 ms apart
    for (let i = 0; i < 40; i += 1) {
      tick();
      fakeNow += 10;
    }

    // Then the typewriter sound plays between 1 and 12 times
    const typewriterCalls = vi.mocked(sfxPlay).mock.calls.filter(([id]) => id === 'typewriter');
    expect(typewriterCalls.length).toBeGreaterThanOrEqual(1);
    expect(typewriterCalls.length).toBeLessThanOrEqual(12);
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

describe('chooseOption plays the choice sound once (mocked sfx module)', () => {
  beforeEach(() => {
    vi.mocked(sfxPlay).mockClear();
    useUiStore.setState({ soundEnabled: true });
    // Given the dialogue node 'n1' is the active node in the game store
    useGameStore.getState().hydrate();
    useGameStore.getState().setState((prev) => ({ ...prev, activeDialogue: 'n1' }));
  });

  it('chooseOption(0) plays the choice sound exactly once, with the choice manifest id', () => {
    // When the player picks the first choice
    chooseOption(0);

    // Then the choice sound is played exactly once
    expect(sfxPlay).toHaveBeenCalledTimes(1);
    expect(sfxPlay).toHaveBeenCalledWith('choice');
  });

  it('chooseOption plays the choice sound once: an unknown index 99 plays no sound', () => {
    // When the player picks an index that is not one of the two choices
    chooseOption(99);

    // Then no choice sound is played
    expect(sfxPlay).not.toHaveBeenCalled();
  });

  it('chooseOption(0) plays nothing while sound is off', () => {
    useUiStore.setState({ soundEnabled: false });

    chooseOption(0);

    expect(sfxPlay).not.toHaveBeenCalled();
  });
});
