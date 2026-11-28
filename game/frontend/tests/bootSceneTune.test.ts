import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '@game/state/gameState';
import { useGameStore } from '../src/store/gameStore';
import { BootScene } from '../src/phaser/BootScene';
import type { SceneDef, WorldDef } from '@game/state/types';
import type { AssetManifest } from '@game/assets/manifest';
import type { SceneSpec } from '@game/content/schema';
import { scene, world } from '../src/runtime/content';
import { startBoyWalk } from '../src/phaser/boyWalk';
import type { SceneObject } from '@game/entities/SceneObject';
import { useSessionStore } from '../src/store/sessionStore';
import { useUiStore } from '../src/store/uiStore';
import { writeSession } from '../src/runtime/sessionSnapshot';
import { startOver } from '../src/runtime/startOver';

// startBoyWalk is a spy: the object click starts a walk, and no real walk or arrival runs.
vi.mock('../src/phaser/boyWalk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/phaser/boyWalk')>();
  return { ...actual, startBoyWalk: vi.fn() };
});

// writeSession is a fake storage write: no localStorage is touched.
vi.mock('../src/runtime/sessionSnapshot', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/runtime/sessionSnapshot')>();
  return { ...actual, writeSession: vi.fn() };
});

// Phaser is a browser canvas runtime; the scene needs Scene.events, the game-object factories
// used by effects and sprites, camera and scale, and the event-name constants.
vi.mock('phaser', () => {
  const fakeGameObject = (): Record<string, unknown> => {
    const obj: Record<string, unknown> = {};
    for (const method of ['setOrigin', 'setDepth', 'setScale', 'setDisplaySize', 'setAlpha', 'setInteractive', 'setVisible', 'setTint', 'clearTint', 'on', 'off', 'once', 'removeAllListeners', 'play']) {
      obj[method] = vi.fn(() => obj);
    }
    obj.destroy = vi.fn();
    return obj;
  };
  return {
    default: {
      Scene: class {
        events = { once: vi.fn() };
        tweens = { killAll: vi.fn() };
        anims = { remove: vi.fn(), exists: vi.fn(() => false), create: vi.fn(), generateFrameNumbers: vi.fn(() => []) };
        textures = { remove: vi.fn(), exists: vi.fn(() => true) };
        input = { keyboard: { on: vi.fn(), off: vi.fn() } };
        scale = { width: 320, height: 240 };
        cameras = { main: { off: vi.fn(), fadeIn: vi.fn() } };
        add = {
          sprite: vi.fn(() => fakeGameObject()),
          rectangle: vi.fn(() => fakeGameObject()),
          image: vi.fn(() => fakeGameObject()),
          text: vi.fn(() => fakeGameObject()),
          particles: vi.fn(() => fakeGameObject()),
        };
      },
      Scenes: { Events: { SHUTDOWN: 'shutdown' } },
      Cameras: { Scene2D: { Events: { FADE_OUT_COMPLETE: 'camerafadeoutcomplete' } } },
      Input: {
        Events: { POINTER_OVER: 'pointerover', POINTER_OUT: 'pointerout', POINTER_DOWN: 'pointerdown' },
      },
      Geom: { Rectangle: Object.assign(vi.fn(), { Contains: vi.fn() }) },
    },
  };
});

// Bundled content is parsed with zod and read via import.meta.glob; the suite supplies a fixed
// world, scene, manifest and scene spec so BootScene is tested against known data only.
vi.mock('../src/runtime/content', (): {
  world: WorldDef;
  scene: SceneDef;
  manifest: AssetManifest;
  sceneSpec: SceneSpec;
} => {
  const world: WorldDef = {
    id: 'test-world',
    title: 'Test World',
    startScene: 'bedroom',
    scenes: ['bedroom'],
    characters: [{ id: 'boy', name: 'Boy' }],
    flags: ['door_open'],
  };
  const scene: SceneDef = {
    id: 'bedroom',
    title: 'Bedroom',
    openingDialogue: 'intro',
    dialogue: [],
    objects: [
      {
        id: 'desk',
        name: 'Desk',
        description: 'A desk',
        actions: [{ id: 'inspect', label: 'Inspect', events: [] }],
        asset: 'desk-img',
        position: { x: 10, y: 20 },
        scale: 1,
        layer: 'objects',
      },
    ],
    effects: [
      { type: 'ambientLight', color: '#202030', alpha: 0.3 },
      { type: 'transition', kind: 'fade', durationMs: 200 },
    ],
    characters: [
      {
        id: 'boy',
        name: 'The Boy',
        position: { x: 150, y: 140 },
        scale: 1,
        layer: 'characters',
        animations: {
          idle: { asset: 'character:boy-sheet', animation: 'idle' },
          walk: { asset: 'character:boy-sheet', animation: 'walk-left' },
          interact: { asset: 'character:boy-sheet', animation: 'interact' },
        },
      },
    ],
  } as unknown as SceneDef;
  const manifest: AssetManifest = {
    version: 1,
    assets: [
      { id: 'desk-img', path: 'desk.png', type: 'image' },
      {
        id: 'character:boy-sheet',
        path: 'boy-sheet.png',
        type: 'spritesheet',
        frames: { frameWidth: 32, frameHeight: 48, frameCount: 13 },
        animations: {
          idle: { frames: [0, 1], frameRate: 4, repeat: -1 },
          'walk-right': { frames: [2, 3, 4, 5], frameRate: 8, repeat: -1 },
          'walk-left': { frames: [6, 7, 8, 9], frameRate: 8, repeat: -1 },
          interact: { frames: [10, 11, 12], frameRate: 8, repeat: 0 },
        },
        origin: { x: 0.5, y: 1 },
      },
    ],
  } as unknown as AssetManifest;
  const sceneSpec = scene as unknown as SceneSpec;
  return { world, scene, manifest, sceneSpec };
});

const TUNE_KEY = 'audio:tune-bedroom';
const makeState = () => createInitialState(world, scene);

// Fake Phaser sound object: play, pause and resume flip isPlaying and isPaused the way Phaser's sound objects do.
type FakeTune = {
  key: string;
  isPlaying: boolean;
  isPaused: boolean;
  play: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
  resume: ReturnType<typeof vi.fn>;
};

const makeTune = (key: string): FakeTune => {
  const tune: FakeTune = {
    key,
    isPlaying: false,
    isPaused: false,
    play: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
  };
  tune.play.mockImplementation(() => {
    tune.isPlaying = true;
    tune.isPaused = false;
    return tune;
  });
  tune.pause.mockImplementation(() => {
    tune.isPlaying = false;
    tune.isPaused = true;
    return tune;
  });
  tune.resume.mockImplementation(() => {
    tune.isPlaying = true;
    tune.isPaused = false;
    return tune;
  });
  return tune;
};

// Fake Phaser sound manager shared by every scene the test boots, as Phaser shares one manager across scene restarts.
const makeSoundManager = () => {
  const tunes = new Map<string, FakeTune>();
  return {
    tunes,
    add: vi.fn((key: string) => {
      const tune = makeTune(key);
      tunes.set(key, tune);
      return tune;
    }),
    get: vi.fn((key: string) => tunes.get(key)),
    getAll: vi.fn((key: string) => {
      const tune = tunes.get(key);
      return tune ? [tune] : [];
    }),
  };
};

// Each booted scene is shut down after the test, so its store subscriptions do not reach the next test.
const booted: BootScene[] = [];
const bootScene = (soundManager: ReturnType<typeof makeSoundManager>): BootScene => {
  const boot = new BootScene();
  (boot as unknown as { sound: unknown }).sound = soundManager;
  booted.push(boot);
  return boot;
};
const shutdown = (boot: BootScene): void => {
  const once = boot.events.once as unknown as ReturnType<typeof vi.fn>;
  const shutdownCall = once.mock.calls.find((call: unknown[]) => call[0] === 'shutdown');
  (shutdownCall?.[1] as () => void)();
};

const deskSpec = {
  id: 'desk',
  position: { x: 50, y: 0 },
  interactionBounds: { x: 100, y: 0, width: 40, height: 20 },
  actions: [{ id: 'inspect' }],
};

describe('BootScene tune', () => {
  beforeEach(() => {
    vi.mocked(startBoyWalk).mockClear();
    vi.mocked(writeSession).mockClear();
    useGameStore.setState({ state: makeState() });
    useSessionStore.getState().reset();
    useUiStore.setState({ soundEnabled: true });
  });

  afterEach(() => {
    for (const boot of booted.splice(0)) shutdown(boot);
  });

  it('BEGIN, an object click, Start over, scene re-entry and mute then unmute keep one tune-bedroom start', () => {
    // Scenario: Given a page load with the session not started and sound on,
    // When BEGIN is pressed, an object is clicked, Start over runs, the scene is re-entered, and sound is muted then unmuted,
    // Then exactly one tune-bedroom sound is added and played, and every later step adds and plays none.
    const soundManager = makeSoundManager();
    const first = bootScene(soundManager);
    const desk = { spec: deskSpec, isFocused: false } as unknown as SceneObject;

    // Page load: the session has not started, so no tune is added.
    first.create();
    expect(soundManager.add).toHaveBeenCalledTimes(0);

    // BEGIN: the one tune starts.
    useSessionStore.setState({ started: true });
    expect(soundManager.add.mock.calls.filter(([key]) => key === TUNE_KEY)).toHaveLength(1);
    expect(soundManager.tunes.get(TUNE_KEY)?.play).toHaveBeenCalledTimes(1);

    // Object click: the boy walks to the desk through startBoyWalk, and no tune start follows.
    first.walkTo(desk);
    expect(startBoyWalk).toHaveBeenCalledTimes(1);
    expect(soundManager.add).toHaveBeenCalledTimes(1);
    expect(soundManager.tunes.get(TUNE_KEY)?.play).toHaveBeenCalledTimes(1);

    // Start over: the stores reset, and no tune start follows.
    startOver();
    expect(soundManager.add).toHaveBeenCalledTimes(1);

    // Scene re-entry: the old scene shuts down and a new one creates on the same manager, in a started session.
    shutdown(first);
    booted.splice(booted.indexOf(first), 1);
    useSessionStore.setState({ started: true });
    const second = bootScene(soundManager);
    second.create();
    expect(soundManager.add.mock.calls.filter(([key]) => key === TUNE_KEY)).toHaveLength(1);
    expect(soundManager.tunes.get(TUNE_KEY)?.play).toHaveBeenCalledTimes(1);

    // Mute then unmute: the same tune is paused and resumed, and no tune is added or played.
    const tune = soundManager.tunes.get(TUNE_KEY);
    useUiStore.setState({ soundEnabled: false });
    useUiStore.setState({ soundEnabled: true });
    expect(soundManager.tunes.get(TUNE_KEY)).toBe(tune);
    expect(tune?.pause).toHaveBeenCalledTimes(1);
    expect(tune?.resume).toHaveBeenCalledTimes(1);
    expect(soundManager.add.mock.calls.filter(([key]) => key === TUNE_KEY)).toHaveLength(1);
    expect(tune?.play).toHaveBeenCalledTimes(1);
  });

  it('mute pauses the one tune and unmute resumes it: Given a started session with its tune playing, when sound is muted then unmuted, then the tune is paused then resumed and exactly one tune-bedroom sound is playing', () => {
    // Scenario: Given a started session with sound on, When sound is muted then unmuted,
    // Then the stored tune is paused then resumed, and getAll(TUNE_KEY) holds exactly one playing sound.
    const soundManager = makeSoundManager();
    const boot = bootScene(soundManager);
    boot.create();
    useSessionStore.setState({ started: true });
    const tune = soundManager.tunes.get(TUNE_KEY);
    expect(tune?.isPlaying).toBe(true);

    // Mute: the tune is paused.
    useUiStore.setState({ soundEnabled: false });
    expect(tune?.pause).toHaveBeenCalledTimes(1);
    expect(tune?.isPaused).toBe(true);
    expect(tune?.isPlaying).toBe(false);

    // Unmute: the same tune is resumed, and it is the only tune-bedroom sound playing.
    useUiStore.setState({ soundEnabled: true });
    expect(tune?.resume).toHaveBeenCalledTimes(1);
    expect(tune?.isPlaying).toBe(true);
    expect(soundManager.getAll(TUNE_KEY).filter((sound) => sound.isPlaying)).toHaveLength(1);
    expect(soundManager.add.mock.calls.filter(([key]) => key === TUNE_KEY)).toHaveLength(1);
  });

  it('mute pauses and unmute resumes one tune-bedroom: Given a started session with its tune playing, when soundEnabled is toggled off then on through the store, then pause is called before resume and getAll holds one playing tune-bedroom', () => {
    const soundManager = makeSoundManager();
    const boot = bootScene(soundManager);
    boot.create();
    useSessionStore.setState({ started: true });
    const tune = soundManager.tunes.get(TUNE_KEY);
    expect(tune?.isPlaying).toBe(true);

    // Mute through the store: the tune is paused and not resumed.
    useUiStore.getState().toggleSound();
    expect(tune?.pause).toHaveBeenCalledTimes(1);
    expect(tune?.resume).toHaveBeenCalledTimes(0);

    // Unmute through the store: the tune is resumed after the pause.
    useUiStore.getState().toggleSound();
    expect(tune?.resume).toHaveBeenCalledTimes(1);
    expect(tune?.pause.mock.invocationCallOrder[0]).toBeLessThan(tune?.resume.mock.invocationCallOrder[0] ?? 0);

    // Exactly one tune-bedroom sound is playing and no second one was added.
    expect(soundManager.getAll(TUNE_KEY).filter((sound) => sound.isPlaying)).toHaveLength(1);
    expect(soundManager.add.mock.calls.filter(([key]) => key === TUNE_KEY)).toHaveLength(1);
  });
});
