import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type Phaser from 'phaser';
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { StartOverDialog } from '../src/components/StartOverDialog';
import { createTypewriterTick } from '../src/components/storySounds';
import { renderSound } from '../src/art/audio/soundSet';
import { chooseOption } from '../src/runtime/chooseOption';
import { play } from '../src/runtime/sfx';
import { createAutosaver, setActiveAutosaver, type Autosaver } from '../src/runtime/sessionAutosave';
import { buildSnapshot, SESSION_KEY } from '../src/runtime/sessionSnapshot';
import { useGameStore } from '../src/store/gameStore';
import { useSessionStore } from '../src/store/sessionStore';
import { useUiStore } from '../src/store/uiStore';
import { setTuneEnabled, startTuneOnce, TUNE_KEY } from '../src/phaser/tuneGuard';
import { advanceBoyWalk, createBoyWalkSession, startBoyWalk, type BoyWalkScene } from '../src/phaser/boyWalk';
import { createStepper } from '../src/phaser/stepSounds';
import { createInitialState } from '@game/state/gameState';
import { scene as bedroomScene, world } from '../src/runtime/content';
import { performObjectAction } from '../src/runtime/objectActions';
import { playDoorSounds } from '../src/runtime/soundActions';

// Unit test for UNIT-802 (REQ-392): story sounds (typewriter throttle, choice, start over) and global mute.
// Real code runs: createTypewriterTick, chooseOption, StartOverDialog, the sfx play entry point, the session
// autosaver and the uiStore. The external dependencies are the Web Audio context (AudioContext, faked below),
// the sound renderer (wrapped only to record which sound id is played) and the scene content (replaced with one
// dialogue node so chooseOption has a choice to pick).

// Records every sound id the real sfx play actually renders (renderSound runs only when a sound plays).
vi.mock('../src/art/audio/soundSet', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/art/audio/soundSet')>();
  return { ...actual, renderSound: vi.fn(actual.renderSound) };
});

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

// Fake Web Audio context: the external audio output. Every started buffer source is recorded.
const startedSources: { start: ReturnType<typeof vi.fn> }[] = [];

class FakeAudioContext {
  destination = {};
  createBuffer(_channels: number, length: number) {
    return { getChannelData: () => new Float32Array(length) };
  }
  createBufferSource() {
    const source = { buffer: null as unknown, connect: vi.fn(), start: vi.fn() };
    startedSources.push(source);
    return source;
  }
}

const renderMock = vi.mocked(renderSound);

// The sound ids the real play entry point rendered, in order.
function playedIds(): string[] {
  return renderMock.mock.calls.map(([id]) => id as string);
}

let autosaver: Autosaver | null = null;

beforeEach(() => {
  vi.stubGlobal('AudioContext', FakeAudioContext);
  renderMock.mockClear();
  startedSources.length = 0;
  useUiStore.setState({ soundEnabled: true });
  // Wire the autosaver the same way the app entry does, so toggling sound writes the saved session.
  autosaver = createAutosaver({
    collect: () => {
      const session = useSessionStore.getState();
      const state = useGameStore.getState().state;
      if (state === null) throw new Error('No game state to save');
      return buildSnapshot({
        started: session.started,
        boy: session.boy,
        storyLog: session.storyLog,
        story: session.story,
        openTab: session.openTab,
        panelCollapsed: session.panelCollapsed,
        soundEnabled: useUiStore.getState().soundEnabled,
        state,
      });
    },
  });
  setActiveAutosaver(autosaver);
  // Given the dialogue node 'n1' is the active node in the game store
  useGameStore.getState().hydrate();
  useGameStore.getState().setState((prev) => ({ ...prev, activeDialogue: 'n1' }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setActiveAutosaver(null);
  autosaver?.dispose();
  autosaver = null;
  vi.unstubAllGlobals();
});

// Fake Phaser sound manager and tune: the external audio object. Each added tune records its play/pause/resume calls.
interface FakeTune {
  isPlaying: boolean;
  isPaused: boolean;
  play: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
  resume: ReturnType<typeof vi.fn>;
}

function makeFakeTune(): FakeTune {
  const tune: FakeTune = {
    isPlaying: false,
    isPaused: false,
    play: vi.fn(() => {
      tune.isPlaying = true;
      tune.isPaused = false;
    }),
    pause: vi.fn(() => {
      tune.isPlaying = false;
      tune.isPaused = true;
    }),
    resume: vi.fn(() => {
      tune.isPlaying = true;
      tune.isPaused = false;
    }),
  };
  return tune;
}

function makeFakeSoundManager() {
  const tunes: FakeTune[] = [];
  const add = vi.fn(() => {
    const tune = makeFakeTune();
    tunes.push(tune);
    return tune;
  });
  return { manager: { add } as unknown as Phaser.Sound.BaseSoundManager, add, tunes };
}

describe('one tune and step alternation', () => {
  beforeEach(() => {
    // Sound is on before each scenario; the tune guard keeps its mute flag at module level.
    setTuneEnabled(true);
  });

  it('keeps one tune copy and plays it once when the tune is started three times', () => {
    // Given a sound manager with no tune yet
    const { manager, add, tunes } = makeFakeSoundManager();

    // When the tune start is requested three times
    const first = startTuneOnce(manager);
    const second = startTuneOnce(manager);
    const third = startTuneOnce(manager);

    // Then exactly one tune is added and played, and every start returns that same tune
    expect(add).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledWith(TUNE_KEY, expect.objectContaining({ loop: true }));
    expect(tunes).toHaveLength(1);
    expect(tunes[0].play).toHaveBeenCalledTimes(1);
    expect(second).toBe(first);
    expect(third).toBe(first);
  });

  it('pauses the same tune on mute and resumes that same instance on unmute', () => {
    // Given the tune has started once
    const { manager, add, tunes } = makeFakeSoundManager();
    const tune = startTuneOnce(manager);

    // When sound is muted and then unmuted
    setTuneEnabled(false);
    expect(tunes[0].pause).toHaveBeenCalledTimes(1);
    setTuneEnabled(true);

    // Then the same instance is resumed, and no second copy is added or played
    expect(tunes[0].resume).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledTimes(1);
    expect(tunes[0].play).toHaveBeenCalledTimes(1);
    expect(startTuneOnce(manager)).toBe(tune);
  });

  it('alternates sfx-step-a and sfx-step-b across five steps, then plays no more steps on arrival', () => {
    // Given the boy is at x 0 with sound on, walking right to x 300 with a fresh walk session
    const onArrive = vi.fn();
    const walkTo = vi.fn();
    const scene: BoyWalkScene = {
      boy: { x: 0, facing: 'right', walkTo },
      session: createBoyWalkSession(),
      characters: null,
      stepper: createStepper(),
    };
    startBoyWalk(scene, 300, onArrive);
    renderMock.mockClear();

    // When the boy walks in small steps until five step sounds have played
    let guard = 0;
    while (playedIds().length < 5 && guard < 500) {
      advanceBoyWalk(scene, 0.1);
      guard += 1;
    }

    // Then the five steps alternate a, b, a, b, a and the boy has not arrived yet
    expect(playedIds()).toEqual(['step-a', 'step-b', 'step-a', 'step-b', 'step-a']);
    expect(onArrive).not.toHaveBeenCalled();

    // When the boy reaches the target
    advanceBoyWalk(scene, 10);

    // Then the walk arrives once and no further step sound plays
    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(scene.boy.x).toBe(300);
    advanceBoyWalk(scene, 0.1);
    expect(playedIds()).toEqual(['step-a', 'step-b', 'step-a', 'step-b', 'step-a']);
  });
});

describe('story sounds and mute', () => {
  it('caps the typewriter at 13 plays when 30 requests arrive within one second', () => {
    // Given fake timers and sound on
    vi.useFakeTimers();
    const start = Date.now();
    const tick = createTypewriterTick(play, () => Date.now(), useUiStore.getState().soundEnabled);

    // When 30 typewriter requests arrive evenly across 1 s
    for (let i = 0; i < 30; i += 1) {
      vi.setSystemTime(start + Math.floor((i * 1000) / 30));
      tick();
    }

    // Then the typewriter plays at most 13 times and at least once
    const typewriterPlays = playedIds().filter((id) => id === 'typewriter');
    expect(typewriterPlays.length).toBeGreaterThanOrEqual(1);
    expect(typewriterPlays.length).toBeLessThanOrEqual(13);
    expect(playedIds().every((id) => id === 'typewriter')).toBe(true);
  });

  it('plays sfx-choice exactly once when a dialogue choice is picked', () => {
    // When the player picks the first choice
    chooseOption(0);

    // Then the choice sound plays exactly once
    expect(playedIds()).toEqual(['choice']);
  });

  it('plays sfx-start-over exactly once when Start over is confirmed', () => {
    // Given the Start over dialog is open with sound on
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(createElement(StartOverDialog, { open: true, onCancel, onConfirm }));

    // When the player confirms Start over
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));

    // Then the start-over sound plays exactly once (from StartOverDialog → startOver) and onConfirm closes once
    expect(playedIds()).toEqual(['start-over']);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('plays nothing while muted and saves soundEnabled false in worldseed:session:v2', () => {
    // Given the player mutes sound through the real toggle
    useUiStore.getState().toggleSound();
    expect(useUiStore.getState().soundEnabled).toBe(false);

    // And the saved session holds soundEnabled false right after the toggle, before Start over resets it
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as { soundEnabled?: unknown } | null;
    expect(saved).not.toBeNull();
    expect(saved?.soundEnabled).toBe(false);

    // When the typewriter, a choice and a Start over confirm all happen
    vi.useFakeTimers();
    const start = Date.now();
    const tick = createTypewriterTick(play, () => Date.now(), useUiStore.getState().soundEnabled);
    for (let i = 0; i < 30; i += 1) {
      vi.setSystemTime(start + Math.floor((i * 1000) / 30));
      tick();
    }
    chooseOption(0);
    render(createElement(StartOverDialog, { open: true, onCancel: vi.fn(), onConfirm: vi.fn() }));
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));

    // Then no sound plays at all
    expect(renderMock).not.toHaveBeenCalled();
    expect(startedSources).toHaveLength(0);
  });

  it('toggles aria-pressed and the saved soundEnabled when the sound button is clicked', () => {
    // Given the header with sound on
    render(createElement(HeaderOverlay));
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const button = screen.getByRole('button', { name: 'Toggle sound' });
    expect(button.getAttribute('aria-pressed')).toBe('true');

    // When the player clicks the sound button
    fireEvent.click(button);

    // Then aria-pressed follows soundEnabled, and the saved session holds soundEnabled false
    expect(useUiStore.getState().soundEnabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.getByRole('button', { name: 'Toggle sound' }).getAttribute('aria-pressed')).toBe('false');
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as { soundEnabled?: unknown } | null;
    expect(saved?.soundEnabled).toBe(false);
  });
});

// Each action plays its own sound id once, arrival adds no sound, and outcome ids play when they occur.
describe('action and outcome sounds once', () => {
  // The action path (performObjectAction) and the walk path (startBoyWalk arrival) both run the real product code.
  const NON_STEP = (id: string) => !id.startsWith('step-');
  const ACTION_SOUNDS: ReadonlyArray<[string, string[]]> = [
    ['inspect', ['inspect']],
    ['push', ['push']],
    ['leave', ['leave']],
    ['search', ['search', 'secret-reveal', 'nothing-found']],
  ];

  beforeEach(() => {
    renderMock.mockClear();
    useUiStore.setState({ soundEnabled: true });
    useGameStore.setState({ state: createInitialState(world, bedroomScene) });
  });

  it.each(ACTION_SOUNDS)(
    'Given the bookshelf, when %s runs, then sfx %s plays exactly once with its outcomes',
    (actionId, expected) => {
      performObjectAction('bookshelf', actionId);

      expect(playedIds()).toEqual([...expected]);
    },
  );

  it.each(ACTION_SOUNDS)(
    'Given a walk to the bookshelf whose action is %s, when the boy arrives, then no action sound plays (expected %s comes only from the button)',
    (actionId) => {
      const onArrive = vi.fn();
      const target = {
        spec: { id: 'bookshelf', position: { x: 300, y: 0 }, actions: [{ id: actionId }] },
      } as unknown as Parameters<typeof startBoyWalk>[1];
      const walkScene: BoyWalkScene = {
        boy: { x: 0, facing: 'right', walkTo: vi.fn() },
        session: createBoyWalkSession(),
        characters: null,
        stepper: createStepper(),
      };

      startBoyWalk(walkScene, target, onArrive);
      advanceBoyWalk(walkScene, 10);

      expect(onArrive).toHaveBeenCalledTimes(1);
      expect(playedIds().filter(NON_STEP)).toEqual([]);
    },
  );

  it('Given the bed, when Search adds the old key, then sfx search and sfx pickup play once each and no nothing-found', () => {
    performObjectAction('bed', 'search');

    expect(playedIds()).toEqual(['search', 'pickup']);
  });

  it('Given the old computer, when Search adds no item, then sfx nothing-found plays once after sfx search', () => {
    performObjectAction('old-computer', 'search');

    expect(playedIds()).toEqual(['search', 'nothing-found']);
  });

  it('Given the player holds the old key, when the door Leave action unlocks the door, then sfx door-open plays once after sfx leave', () => {
    useGameStore.setState((prev) => ({
      state: prev.state === null ? null : { ...prev.state, inventory: ['old-key'] },
    }));

    performObjectAction('door', 'leave');

    expect(playedIds()).toEqual(['leave', 'door-open']);
  });

  it('Given the door flag flips from open to closed, when the door sounds are checked, then sfx door-close plays once', () => {
    const before = { ...createInitialState(world, bedroomScene), flags: { door_unlocked: true } };
    const after = { ...before, flags: { door_unlocked: false } };

    playDoorSounds(before, after, true);

    expect(playedIds()).toEqual(['door-close']);
  });

  it('Given the sfx-inspect and sfx-leave wav files, when they are compared, then their bytes differ', () => {
    const audioDir = join(process.cwd(), '..', 'public', 'assets', 'worlds', 'the-boys-room', 'audio');
    const inspect = readFileSync(join(audioDir, 'sfx-inspect.wav'));
    const leave = readFileSync(join(audioDir, 'sfx-leave.wav'));

    expect(inspect.equals(leave)).toBe(false);
  });
});
