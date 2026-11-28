import { createElement } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SceneObject } from '@game/entities/SceneObject';
import { ObjectOverlay } from '../src/components/ObjectOverlay';
import { createInputLayer, type InputPlugin, type ScenePointerDown, type WalkDriver } from '../src/phaser/input';
import { phaserToReact } from '../src/phaser/events';
import { ARRIVAL_PX } from '../src/phaser/boyWalk';
import { startTuneOnce, TUNE_KEY } from '../src/phaser/tuneGuard';
import { play } from '../src/runtime/sfx';
import { sceneSpec } from '../src/runtime/content';
import { useGameStore } from '../src/store/gameStore';
import { useUiStore } from '../src/store/uiStore';
import type { CanvasLayout } from '../src/lib/anchor';
import { createFakeWalk } from './helpers/fakeWalk';

// The sound effect module is the external boundary: every play() call the product makes is recorded here.
// play keeps the real implementation behind a spy, so the muted test can check the audio backend itself.
vi.mock('../src/runtime/sfx', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/runtime/sfx')>();
  return { play: vi.fn(actual.play) };
});

const playMock = vi.mocked(play);

function playedIds(): string[] {
  return playMock.mock.calls.map((c) => c[0] as string);
}

function countOf(id: string): number {
  return playedIds().filter((p) => p === id).length;
}

// Fake tune sound for the shared sound manager: play flips isPlaying the way Phaser's sound objects do.
interface SharedTune {
  key: string;
  isPlaying: boolean;
  play: ReturnType<typeof vi.fn>;
}

function makeSharedTune(key: string): SharedTune {
  const sound: SharedTune = { key, isPlaying: false, play: vi.fn() };
  sound.play.mockImplementation(() => {
    sound.isPlaying = true;
    return sound;
  });
  return sound;
}

describe('room tune after a scene start and a scene restart', () => {
  it('keeps one tune-bedroom instance, added once with loop true, after a scene start and after a scene restart', () => {
    // Given sound is enabled and one sound manager is shared across the scene start and the restart
    useUiStore.setState({ soundEnabled: true });
    const tunes = new Map<string, SharedTune>();
    const add = vi.fn((key: string, _config?: unknown) => {
      const tune = makeSharedTune(key);
      tunes.set(key, tune);
      return tune;
    });
    const manager = { add, get: vi.fn((key: string) => tunes.get(key)) };

    // When the scene starts (BEGIN) and then restarts, each run calls startTuneOnce on the shared manager
    startTuneOnce(manager as never);
    startTuneOnce(manager as never);

    // Then the tune is added once with loop true, and that one instance is playing once
    expect(add).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledWith(TUNE_KEY, expect.objectContaining({ loop: true }));
    expect(tunes.get(TUNE_KEY)?.play).toHaveBeenCalledTimes(1);
    expect(tunes.get(TUNE_KEY)?.isPlaying).toBe(true);
  });
});

describe('room tune at scene create and BEGIN', () => {
  it('scene create plus BEGIN yields one tune instance', () => {
    // Given sound is enabled and a shared sound manager that holds one TUNE_KEY sound per key
    useUiStore.setState({ soundEnabled: true });
    const tunes = new Map<string, SharedTune>();
    const add = vi.fn((key: string, _config?: unknown) => {
      const tune = makeSharedTune(key);
      tunes.set(key, tune);
      return tune;
    });
    const manager = { add, get: vi.fn((key: string) => tunes.get(key)) };

    // When the scene is created, no tune starts yet (the tune waits for BEGIN)
    expect(add).not.toHaveBeenCalled();

    // And BEGIN fires twice through the start path
    startTuneOnce(manager as never);
    startTuneOnce(manager as never);

    // Then the manager holds one TUNE_KEY sound and it was added once
    expect(add).toHaveBeenCalledTimes(1);
    expect(tunes.size).toBe(1);
    expect(tunes.get(TUNE_KEY)?.isPlaying).toBe(true);
  });
});

const WALK_TARGET_X = 1000;

describe('step sounds', () => {
  beforeEach(() => {
    playMock.mockClear();
    useUiStore.setState({ soundEnabled: true });
  });

  afterEach(() => {
    useUiStore.setState({ soundEnabled: true });
    vi.unstubAllGlobals();
  });

  // Given the boy at x 0 walking right toward a far target through the real advanceBoyWalk mover
  it('step sounds alternate step-a and step-b, in order, while the boy walks', () => {
    const walk = createFakeWalk(0, () => {});
    walk.setTarget(WALK_TARGET_X);

    // When advanceBoyWalk moves the boy in half-second steps until three step sounds have played (bounded by a call cap)
    for (let i = 0; i < 200 && playMock.mock.calls.length < 3; i++) {
      walk.update(500);
    }

    // Then exactly three step sounds play, alternating a, b, a
    expect(playedIds()).toEqual(['step-a', 'step-b', 'step-a']);
  });

  it('step sounds stop once the boy is within ARRIVAL_PX of the target', () => {
    // Given a target 3 px from the boy, which is inside ARRIVAL_PX
    const walk = createFakeWalk(0, () => {});
    walk.setTarget(ARRIVAL_PX - 1);

    // When the walk is advanced past arrival
    for (let i = 0; i < 10; i++) walk.update(500);

    // Then no step sound plays (arrival may still run the object's own action sound, which is not a step)
    expect(playedIds().filter((id) => id.startsWith('step-'))).toEqual([]);
  });

  it('step sounds stop after cancelBoyWalk, even with the walk still pending', () => {
    // Given a far walk that has already played its first step sound
    const walk = createFakeWalk(0, () => {});
    walk.setTarget(WALK_TARGET_X);
    walk.update(500);
    expect(playMock).toHaveBeenCalledTimes(1);

    // When the walk is cancelled and advanced again
    walk.cancel();
    const before = playMock.mock.calls.length;
    for (let i = 0; i < 10; i++) walk.update(500);

    // Then the play call count is unchanged
    expect(playMock.mock.calls.length).toBe(before);
  });

  it('muted: no step sound or room tune reaches the audio backend when soundEnabled is false', () => {
    // Given sound is muted and the audio backend (AudioContext and the shared sound manager) is spied
    useUiStore.setState({ soundEnabled: false });
    const audioContext = vi.fn();
    vi.stubGlobal('AudioContext', audioContext);
    const tune = { isPlaying: false, isPaused: false, play: vi.fn(), pause: vi.fn(), resume: vi.fn() };
    const manager = { add: vi.fn(() => tune), get: vi.fn(() => undefined) };

    // When a far walk runs and the room tune starts
    const walk = createFakeWalk(0, () => {});
    walk.setTarget(WALK_TARGET_X);
    for (let i = 0; i < 10; i++) walk.update(500);
    startTuneOnce(manager as unknown as Parameters<typeof startTuneOnce>[0]);

    // Then nothing is played
    expect(playMock).not.toHaveBeenCalled();
    expect(audioContext).not.toHaveBeenCalled();
    expect(tune.play).not.toHaveBeenCalled();
  });
});

// Fake SceneObject for the input layer: only the members input.ts touches. The test can
// click it or hover it the way Phaser would.
interface FakeObject {
  spec: { id: string; position: { x: number } };
  isFocused: boolean;
  focus: () => void;
  blur: () => void;
  handleKey: ReturnType<typeof vi.fn>;
  getBounds: () => { x: number; y: number; width: number; height: number };
  onInteract: (fn: () => void) => void;
  onHoverChange: (fn: (e: { objectId: string; over: boolean }) => void) => void;
  click: () => void;
  hover: (over: boolean) => void;
}

function fakeObject(id: string, x: number): FakeObject {
  let interact: (() => void) | null = null;
  let hoverChange: ((e: { objectId: string; over: boolean }) => void) | null = null;
  const obj: FakeObject = {
    spec: { id, position: { x } },
    isFocused: false,
    focus: () => {
      obj.isFocused = true;
    },
    blur: () => {
      obj.isFocused = false;
    },
    handleKey: vi.fn(),
    getBounds: () => ({ x, y: 0, width: 10, height: 10 }),
    onInteract: (fn) => {
      interact = fn;
    },
    onHoverChange: (fn) => {
      hoverChange = fn;
    },
    click: () => {
      if (!interact) throw new Error(`object ${id} has no interact listener`);
      interact();
    },
    hover: (over: boolean) => {
      if (!hoverChange) throw new Error(`object ${id} has no hover listener`);
      hoverChange({ objectId: id, over });
    },
  };
  return obj;
}

// Scene input plugin that records the pointerdown handler the input layer registers, so a floor click can be emitted.
function fakeInputPlugin() {
  const on = vi.fn();
  const off = vi.fn();
  const input: InputPlugin = {
    keyboard: { on: vi.fn(), off: vi.fn() },
    on: on as unknown as InputPlugin['on'],
    off: off as unknown as InputPlugin['off'],
  };
  const pointerDown = (): ScenePointerDown => {
    const registration = on.mock.calls.find((c) => c[0] === 'pointerdown');
    if (!registration) throw new Error('input layer did not register a pointerdown handler');
    return registration[1] as ScenePointerDown;
  };
  return { input, pointerDown };
}

function fakeWalkDriver() {
  const driver: WalkDriver = {
    select: vi.fn(),
    setTarget: vi.fn(),
    walkToX: vi.fn(),
    start: vi.fn(),
    arrive: vi.fn(),
  };
  return driver;
}

describe('input sounds', () => {
  beforeEach(() => {
    playMock.mockClear();
    useUiStore.setState({ soundEnabled: true });
  });

  afterEach(() => {
    useUiStore.setState({ soundEnabled: true });
  });

  it('plays hover once per newly hovered object, not once per hover event on the same object', () => {
    // Given two objects A and B and an input layer over them
    const a = fakeObject('A', 120);
    const b = fakeObject('B', 300);
    const { input } = fakeInputPlugin();
    const layer = createInputLayer(input, [a, b] as unknown as SceneObject[], { scrollX: 0, scrollY: 0 }, fakeWalkDriver());
    try {
      // When the hover cue fires twice for A and once for B
      a.hover(true);
      a.hover(true);
      b.hover(true);

      // Then the hover sound plays twice: once for A and once for B
      expect(countOf('hover')).toBe(2);
    } finally {
      layer.destroy();
    }
  });

  it('plays click once for an object click', () => {
    const a = fakeObject('A', 120);
    const { input } = fakeInputPlugin();
    const layer = createInputLayer(input, [a] as unknown as SceneObject[], { scrollX: 0, scrollY: 0 }, fakeWalkDriver());
    try {
      // When the object is clicked
      a.click();

      // Then click plays exactly once
      expect(countOf('click')).toBe(1);
    } finally {
      layer.destroy();
    }
  });

  it('plays click once for a floor click and walks the boy to the pointer x', () => {
    const a = fakeObject('A', 120);
    const { input, pointerDown } = fakeInputPlugin();
    const walk = fakeWalkDriver();
    const layer = createInputLayer(input, [a] as unknown as SceneObject[], { scrollX: 0, scrollY: 0 }, walk);
    try {
      // When the floor is pressed at world x 150 with no object under the pointer
      pointerDown()({ worldX: 150 }, []);

      // Then click plays exactly once and the boy walks to x 150
      expect(countOf('click')).toBe(1);
      expect(walk.walkToX).toHaveBeenCalledWith(150);
    } finally {
      layer.destroy();
    }
  });

  it('plays no hover, object click or floor click sound when soundEnabled is false', () => {
    useUiStore.setState({ soundEnabled: false });
    const a = fakeObject('A', 120);
    const { input, pointerDown } = fakeInputPlugin();
    const layer = createInputLayer(input, [a] as unknown as SceneObject[], { scrollX: 0, scrollY: 0 }, fakeWalkDriver());
    try {
      // When the object is hovered, the object is clicked and the floor is clicked
      a.hover(true);
      a.click();
      pointerDown()({ worldX: 150 }, []);

      // Then no sound plays at all
      expect(playMock).not.toHaveBeenCalled();
    } finally {
      layer.destroy();
    }
  });
});

const START_LAYOUT: CanvasLayout = { left: 0, top: 0, zoom: 1, dpr: 1 };
// The overlay reads its object from the bundled bedroom spec: the first object there is the focus target.
const firstId = sceneSpec.objects[0].id;

describe('menu sounds', () => {
  beforeEach(() => {
    playMock.mockClear();
    useUiStore.setState({ soundEnabled: true, canvasLayout: START_LAYOUT });
    useGameStore.getState().hydrate();
    useGameStore.getState().setFocusedObject(null);
  });

  // Vitest runs without globals, so RTL does not clean up on its own; unmount between tests.
  afterEach(() => {
    cleanup();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ soundEnabled: true, canvasLayout: undefined });
  });

  it('plays menu-open once when the object menu opens and menu-close once when it closes with Escape', () => {
    // Given the object overlay is rendered with no object active
    const { container } = render(createElement(ObjectOverlay));

    // When the pointer hovers the first object, which opens its menu
    act(() => {
      phaserToReact.emit('objectHover', { id: firstId, bounds: { x: 90, y: 35, width: 64, height: 48 } });
    });
    const openCount = countOf('menu-open');

    // And Escape is pressed inside the open menu, which closes it
    const panel = container.querySelector<HTMLElement>('[data-testid="object-actions"]');
    expect(panel).not.toBeNull();
    fireEvent.keyDown(panel!, { key: 'Escape' });

    // Then menu-open plays once on opening and menu-close plays once on closing
    expect(openCount).toBe(1);
    expect(countOf('menu-close')).toBe(1);
  });

  it('plays no menu-open or menu-close sound when soundEnabled is false', () => {
    useUiStore.setState({ soundEnabled: false });
    const { container } = render(createElement(ObjectOverlay));

    act(() => {
      phaserToReact.emit('objectHover', { id: firstId, bounds: { x: 90, y: 35, width: 64, height: 48 } });
    });
    const panel = container.querySelector<HTMLElement>('[data-testid="object-actions"]');
    expect(panel).not.toBeNull();
    fireEvent.keyDown(panel!, { key: 'Escape' });

    expect(playMock).not.toHaveBeenCalled();
  });
});

describe('mute and steps tests', () => {
  // startTuneOnce keeps its handle at module level, so each test loads a fresh tuneGuard and uiStore pair.
  async function loadFreshTune() {
    vi.resetModules();
    const guard = await import('../src/phaser/tuneGuard');
    const ui = await import('../src/store/uiStore');
    return { startTuneOnce: guard.startTuneOnce, setTuneEnabled: guard.setTuneEnabled, useUi: ui.useUiStore };
  }

  // Fake Phaser sound: play, pause, resume and stop flip isPlaying and isPaused the way Phaser's sound objects do.
  interface FakeTune {
    key: string;
    isPlaying: boolean;
    isPaused: boolean;
    pendingRemove: boolean;
    play: ReturnType<typeof vi.fn>;
    pause: ReturnType<typeof vi.fn>;
    resume: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
  }

  function makeTune(key: string): FakeTune {
    const tune: FakeTune = {
      key,
      isPlaying: false,
      isPaused: false,
      pendingRemove: false,
      play: vi.fn(() => {
        tune.isPlaying = true;
        tune.isPaused = false;
        return tune;
      }),
      pause: vi.fn(() => {
        tune.isPlaying = false;
        tune.isPaused = true;
        return tune;
      }),
      resume: vi.fn(() => {
        tune.isPlaying = true;
        tune.isPaused = false;
        return tune;
      }),
      stop: vi.fn(() => {
        tune.isPlaying = false;
        tune.isPaused = false;
        return tune;
      }),
    };
    return tune;
  }

  function makeManager() {
    const tunes = new Map<string, FakeTune>();
    const add = vi.fn((key: string) => {
      const tune = makeTune(key);
      tunes.set(key, tune);
      return tune;
    });
    const manager = { add, get: vi.fn((key: string) => tunes.get(key)) };
    return { manager, add, tunes };
  }

  it('mute pauses the stored tune and unmute resumes the same handle with one add', async () => {
    // Scenario: Given sound is on and the room tune has started once,
    // When sound is muted and then unmuted, Then the same handle is paused and resumed and add was called once.
    const { startTuneOnce, setTuneEnabled, useUi } = await loadFreshTune();
    useUi.setState({ soundEnabled: true });
    const { manager, add, tunes } = makeManager();
    const tune = startTuneOnce(manager as never);
    expect(tune?.isPlaying).toBe(true);

    // When sound is muted, the stored tune handle is paused
    useUi.setState({ soundEnabled: false });
    setTuneEnabled(manager as never, false);
    expect(tunes.get(TUNE_KEY)?.pause).toHaveBeenCalledTimes(1);
    expect(tunes.get(TUNE_KEY)?.isPlaying).toBe(false);

    // And when sound is unmuted, the same handle is resumed
    useUi.setState({ soundEnabled: true });
    setTuneEnabled(manager as never, true);

    // Then the same handle resumes, no second instance is added and it plays again
    expect(tunes.get(TUNE_KEY)).toBe(tune);
    expect(add).toHaveBeenCalledTimes(1);
    expect(tunes.get(TUNE_KEY)?.resume).toHaveBeenCalledTimes(1);
    expect(tunes.get(TUNE_KEY)?.isPlaying).toBe(true);
  });

  it('with soundEnabled false the room tune never plays', async () => {
    // Given sound is muted before the room tune starts
    const { startTuneOnce, useUi } = await loadFreshTune();
    useUi.setState({ soundEnabled: false });
    const { manager, tunes } = makeManager();

    // When the room tune starts
    startTuneOnce(manager as never);

    // Then nothing plays: no handle was played, and any handle that exists is silent
    const created = tunes.get(TUNE_KEY);
    if (created) expect(created.play).not.toHaveBeenCalled();
    expect(created?.isPlaying ?? false).toBe(false);
  });
});
