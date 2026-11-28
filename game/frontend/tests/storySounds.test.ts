// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createTypewriterTick, playChoiceSelect } from '../src/components/storySounds';
import { StartOverDialog } from '../src/components/StartOverDialog';
import { StoryPanel } from '../src/components/StoryPanel';
import { chooseOption } from '../src/runtime/chooseOption';
import { useGameStore } from '../src/store/gameStore';
import { useUiStore } from '../src/store/uiStore';
import { play as sfxPlay } from '../src/runtime/sfx';
import { buildSnapshot, readSession, writeSession } from '../src/runtime/sessionSnapshot';
import { createInitialState } from '@game/state/gameState';
import { scene, world } from '../src/runtime/content';
import { createSoundGate, storySoundGate } from '../src/runtime/storySounds';
import { playStartOver } from '../src/runtime/startOverSound';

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

  it('plays the typewriter sound again for a tick arriving 1000 ms after the burst', async () => {
    // The sfx path is gated by the app gate, which reads performance.now, so that is the fake clock here.
    const { play, createTypewriterTick: createTick } = await loadFreshTypewriter();
    let fakeNow = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => fakeNow);
    const tick = createTick(play, undefined, true);

    for (let i = 0; i < 40; i += 1) {
      tick();
      fakeNow += 10;
    }
    const callsAfterBurst = play.mock.calls.length;

    fakeNow += 1000;
    tick();
    clock.mockRestore();

    expect(play.mock.calls.length).toBe(callsAfterBurst + 1);
    expect(play.mock.calls[callsAfterBurst]).toEqual(['typewriter']);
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

  it('typewriter caps at 12 per second: given 40 ticks 10 ms apart, then at most 12 and at least 1 typewriter sounds play', async () => {
    // Given the performance clock is the fake clock, advanced by the test, and a fresh app gate
    const { play, createTypewriterTick: createTick } = await loadFreshTypewriter();
    let fakeNow = 0;
    performanceNowSpy = vi.spyOn(performance, 'now').mockImplementation(() => fakeNow);
    const tick = createTick(play, undefined, true);

    // When 40 ticks arrive 10 ms apart
    for (let i = 0; i < 40; i += 1) {
      tick();
      fakeNow += 10;
    }

    // Then the typewriter sound plays between 1 and 12 times
    const typewriterCalls = play.mock.calls.filter(([id]) => id === 'typewriter');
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

// In-memory stand-in for window.localStorage (the external browser store is mocked).
function createMemoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key: string) => items.get(key) ?? null,
    key: (index: number) => Array.from(items.keys())[index] ?? null,
    removeItem: (key: string) => {
      items.delete(key);
    },
    setItem: (key: string, value: string) => {
      items.set(key, String(value));
    },
  } as Storage;
}

// storySounds keeps its throttle state at module level, so each test loads a fresh module instance.
async function loadStorySounds() {
  vi.resetModules();
  return import('../src/runtime/storySounds');
}

describe('story sounds', () => {
  beforeEach(() => {
    vi.mocked(sfxPlay).mockClear();
    vi.stubGlobal('localStorage', createMemoryStorage());
    useUiStore.setState({ soundEnabled: true });
    useGameStore.getState().hydrate();
    useGameStore.getState().setState((prev) => ({ ...prev, activeDialogue: 'n1' }));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('plays the typewriter sound at most 12 times when ticks arrive every 10 ms for 1 s of fake time', async () => {
    const { createSoundGate } = await loadStorySounds();
    const play = vi.fn();
    let fakeNow = 0;
    const gate = createSoundGate(play, () => true, () => fakeNow);

    for (let i = 0; i < 100; i += 1) {
      gate.typewriter('typewriter');
      fakeNow += 10;
    }

    expect(play.mock.calls.length).toBeGreaterThan(0);
    expect(play.mock.calls.length).toBeLessThanOrEqual(12);
    expect(play.mock.calls.every(([id]) => id === 'typewriter')).toBe(true);
  });

  it('plays no typewriter sound for any tick while soundEnabled is false', async () => {
    const { createSoundGate } = await loadStorySounds();
    const play = vi.fn();
    let fakeNow = 0;
    const gate = createSoundGate(play, () => false, () => fakeNow);

    for (let i = 0; i < 100; i += 1) {
      gate.typewriter('typewriter');
      fakeNow += 10;
    }

    expect(play).not.toHaveBeenCalled();
  });

  it('plays the choice sound exactly once when a choice is picked', () => {
    chooseOption(0);

    expect(sfxPlay).toHaveBeenCalledTimes(1);
    expect(sfxPlay).toHaveBeenCalledWith('choice');
  });

  it('plays the start-over sound exactly once when Start over is confirmed', () => {
    const onConfirm = vi.fn();
    render(createElement(StartOverDialog, { open: true, onCancel: vi.fn(), onConfirm }));

    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));

    expect(sfxPlay).toHaveBeenCalledTimes(1);
    expect(sfxPlay).toHaveBeenCalledWith('start-over');
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('keeps soundEnabled false unchanged after a session save and restore', () => {
    useUiStore.setState({ soundEnabled: false });
    writeSession(
      buildSnapshot({
        started: true,
        boy: null,
        storyLog: [],
        story: { speaker: '', line: '', choices: [] },
        openTab: 'inventory',
        panelCollapsed: false,
        soundEnabled: useUiStore.getState().soundEnabled,
        state: createInitialState(world, scene),
      }),
    );

    expect(readSession()?.soundEnabled).toBe(false);
  });

  it('keeps soundEnabled true unchanged after a session save and restore', () => {
    writeSession(
      buildSnapshot({
        started: true,
        boy: null,
        storyLog: [],
        story: { speaker: '', line: '', choices: [] },
        openTab: 'inventory',
        panelCollapsed: false,
        soundEnabled: useUiStore.getState().soundEnabled,
        state: createInitialState(world, scene),
      }),
    );

    expect(readSession()?.soundEnabled).toBe(true);
  });
});

describe('sound gate (fake clock, vi.fn play, mute-aware)', () => {
  beforeEach(() => {
    vi.mocked(sfxPlay).mockClear();
    useUiStore.setState({ soundEnabled: true });
  });

  it('typewriter plays at most 12 times when 30 calls arrive over 1000 ms of fake time', () => {
    const play = vi.fn();
    let fakeNow = 0;
    const gate = createSoundGate(play, () => true, () => fakeNow);

    for (let i = 0; i < 30; i += 1) {
      gate.typewriter('typewriter');
      fakeNow += 1000 / 30;
    }

    expect(play.mock.calls.length).toBeGreaterThanOrEqual(1);
    expect(play.mock.calls.length).toBeLessThanOrEqual(12);
    expect(play.mock.calls.every(([id]) => id === 'typewriter')).toBe(true);
  });

  it('gate play passes the choice id through when enabled, so choice plays the choice sound', () => {
    const play = vi.fn();
    const gate = createSoundGate(play, () => true, () => 0);

    gate.play('choice');

    expect(play).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledWith('choice');
  });

  it('Start over confirm plays the start-over sound through the app gate', () => {
    playStartOver();

    expect(sfxPlay).toHaveBeenCalledTimes(1);
    expect(sfxPlay).toHaveBeenCalledWith('start-over');
  });

  it('with isEnabled false nothing plays for typewriter, choice or start-over', () => {
    const play = vi.fn();
    let fakeNow = 0;
    const gate = createSoundGate(play, () => false, () => fakeNow);

    for (let i = 0; i < 30; i += 1) {
      gate.typewriter('typewriter');
      fakeNow += 1000 / 30;
    }
    gate.play('choice');
    gate.play('start-over');

    expect(play).not.toHaveBeenCalled();
  });

  it('app gate plays nothing for the choice or start-over sound while soundEnabled is false', () => {
    useUiStore.setState({ soundEnabled: false });

    storySoundGate.play('choice');
    playStartOver();

    expect(sfxPlay).not.toHaveBeenCalled();
  });
});

// The app gate keeps its throttle state at module level, so these tests load a fresh sfx mock and
// story sounds module each time, and drive performance.now (the gate's clock) with a fake clock.
async function loadFreshTypewriter() {
  vi.resetModules();
  const sfx = await import('../src/runtime/sfx');
  const components = await import('../src/components/storySounds');
  return { play: vi.mocked(sfx.play), createTypewriterTick: components.createTypewriterTick };
}

describe('typewriter throttle and stop rules (sfx mocked, fake timers)', () => {
  beforeEach(() => {
    vi.mocked(sfxPlay).mockClear();
    vi.useFakeTimers();
    useUiStore.setState({ soundEnabled: true });
    useGameStore.getState().hydrate();
    useGameStore.getState().setState((prev) => ({ ...prev, activeDialogue: 'n1' }));
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('plays at most 12 typewriter sounds when ticks arrive every 10 ms for 1 s of fake time', async () => {
    const { play, createTypewriterTick: createTick } = await loadFreshTypewriter();
    let fakeNow = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => fakeNow);
    const tick = createTick(play, undefined, true);

    for (let i = 0; i < 100; i += 1) {
      tick();
      fakeNow += 10;
    }

    const typewriterCalls = play.mock.calls.filter(([id]) => id === 'typewriter');
    expect(typewriterCalls.length).toBeGreaterThanOrEqual(1);
    expect(typewriterCalls.length).toBeLessThanOrEqual(12);
    expect(play.mock.calls.length).toBe(typewriterCalls.length);
  });

  it('plays a tick exactly 83 ms after the last played tick and drops a tick 82 ms after it', async () => {
    const { play, createTypewriterTick: createTick } = await loadFreshTypewriter();
    let fakeNow = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => fakeNow);
    const tick = createTick(play, undefined, true);

    tick();
    fakeNow += 82;
    tick();
    expect(play).toHaveBeenCalledTimes(1);

    fakeNow += 1;
    tick();
    expect(play).toHaveBeenCalledTimes(2);
    expect(play.mock.calls.every(([id]) => id === 'typewriter')).toBe(true);
  });

  it('plays no typewriter sound through the sfx path for any tick while soundEnabled is false', async () => {
    const { play, createTypewriterTick: createTick } = await loadFreshTypewriter();
    let fakeNow = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => fakeNow);
    const tick = createTick(play, undefined, false);

    for (let i = 0; i < 100; i += 1) {
      tick();
      fakeNow += 10;
    }

    expect(play).not.toHaveBeenCalled();
  });

  it('ticks while the story line is revealed and stops once the full line is shown', () => {
    const text = 'What will you do?';
    let fakeNow = 1_000_000;
    vi.spyOn(performance, 'now').mockImplementation(() => fakeNow);
    render(createElement(StoryPanel));
    const body = screen.getByRole('region', { name: 'Dialogue' }).querySelector('p');
    expect(body).not.toBeNull();

    // While the line is revealed, one 40 ms reveal step per character.
    for (let i = 0; i < text.length; i += 1) {
      act(() => {
        vi.advanceTimersByTime(40);
      });
      fakeNow += 40;
    }
    expect(body!.textContent).toBe(text);
    const callsWhenComplete = vi.mocked(sfxPlay).mock.calls.length;
    expect(callsWhenComplete).toBeGreaterThanOrEqual(1);

    // Once the full line shows, no further typewriter tick plays.
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    fakeNow += 2000;
    expect(vi.mocked(sfxPlay).mock.calls.length).toBe(callsWhenComplete);
    expect(vi.mocked(sfxPlay).mock.calls.every(([id]) => id === 'typewriter')).toBe(true);
  });

  it('plays no typewriter sound while the story panel reveals text with sound off', () => {
    useUiStore.setState({ soundEnabled: false });
    let fakeNow = 2_000_000;
    vi.spyOn(performance, 'now').mockImplementation(() => fakeNow);
    render(createElement(StoryPanel));

    for (let i = 0; i < 30; i += 1) {
      act(() => {
        vi.advanceTimersByTime(40);
      });
      fakeNow += 40;
    }

    expect(sfxPlay).not.toHaveBeenCalled();
  });
});

describe('chooseOption sound tests (sfx mocked)', () => {
  beforeEach(() => {
    vi.mocked(sfxPlay).mockClear();
    useUiStore.setState({ soundEnabled: true });
    // Given the dialogue node 'n1' with two choices is the active node in the game store
    useGameStore.getState().hydrate();
    useGameStore.getState().setState((prev) => ({ ...prev, activeDialogue: 'n1' }));
  });

  it('choice: given a valid choice index, when chooseOption runs, then play is called exactly once with the choice sound id', () => {
    chooseOption(1);

    expect(sfxPlay).toHaveBeenCalledTimes(1);
    expect(sfxPlay).toHaveBeenCalledWith('choice');
  });

  it('choice: given an invalid choice index, when chooseOption runs, then play is never called', () => {
    chooseOption(5);

    expect(sfxPlay).toHaveBeenCalledTimes(0);
  });

  it('choice: given soundEnabled is false, when chooseOption runs with a valid index, then play is never called', () => {
    useUiStore.setState({ soundEnabled: false });

    chooseOption(0);

    expect(sfxPlay).toHaveBeenCalledTimes(0);
  });
});
