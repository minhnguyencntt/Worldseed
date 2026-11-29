import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '@game/state/gameState';
import { useGameStore } from '../src/store/gameStore';
import { BootScene } from '../src/phaser/BootScene';
import type { SceneDef, WorldDef } from '@game/state/types';
import type { AssetManifest } from '@game/assets/manifest';
import type { SceneSpec } from '@game/content/schema';
import { scene, world } from '../src/runtime/content';
import { useSessionStore } from '../src/store/sessionStore';
import { useUiStore } from '../src/store/uiStore';
import { play } from '../src/runtime/sfx';
import { ARRIVAL_PX, WALK_SPEED_PX_PER_S, advanceBoyWalk, cancelBoyWalk } from '../src/phaser/boyWalk';
import { createStepper, STEP_INTERVAL_S } from '../src/phaser/stepSounds';
import { audioStarts, installFakeAudio, removeFakeAudio } from './helpers/fakeAudio';

// play keeps its real sound-off gate; the Web Audio output is the faked external dependency (helpers/fakeAudio).
// The played ids are read back from the play spy, and audioStarts shows what reached audio.
vi.mock('../src/runtime/sfx', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/runtime/sfx')>();
  return { ...actual, play: vi.fn(actual.play) };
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
        time = { addEvent: vi.fn(() => ({ remove: vi.fn() })) };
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
      Animations: { Events: { ANIMATION_COMPLETE: 'animationcomplete' } },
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
    objects: [],
    effects: [],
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

const makeState = () => createInitialState(world, scene);

// Each booted scene is shut down after the test, so its store subscriptions do not reach the next test.
const booted: BootScene[] = [];
const bootScene = (): BootScene => {
  const boot = new BootScene();
  booted.push(boot);
  return boot;
};
const shutdown = (boot: BootScene): void => {
  const once = boot.events.once as unknown as ReturnType<typeof vi.fn>;
  const shutdownCall = once.mock.calls.find((call: unknown[]) => call[0] === 'shutdown');
  (shutdownCall?.[1] as () => void)();
};

// Fake clock: each frame is handed to advanceBoyWalk as a fixed delta in milliseconds, so time only moves when the test advances it.
const FRAME_MS = 100;
const WALK_TARGET_X = 350;
const MAX_FRAMES = 200;

const playedIds = (): unknown[] => vi.mocked(play).mock.calls.map((call) => call[0]);

// Runs frames through the real advanceBoyWalk until the boy's x reaches the target, and returns the number of frames it took.
const walkUntilArrival = (boot: BootScene): number => {
  let frames = 0;
  while (Math.abs(WALK_TARGET_X - boot.boy.x) > ARRIVAL_PX && frames < MAX_FRAMES) {
    advanceBoyWalk(boot, FRAME_MS / 1000);
    frames++;
  }
  return frames;
};

describe('BootScene walk steps', () => {
  beforeEach(() => {
    vi.mocked(play).mockClear();
    installFakeAudio();
    useGameStore.setState({ state: makeState() });
    useSessionStore.getState().reset();
    useUiStore.setState({ soundEnabled: true });
  });

  afterEach(() => {
    for (const boot of booted.splice(0)) shutdown(boot);
    removeFakeAudio();
  });

  it('BootScene.create starts no step timer: no time.addEvent and no setInterval is registered', () => {
    // Scenario: Given a BootScene with the Phaser time and timer functions observed,
    // When BootScene.create runs,
    // Then no time event and no interval is registered, so step sounds cannot start from a separate timer.
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
    try {
      const boot = bootScene();
      boot.create();
      expect(boot.time.addEvent).not.toHaveBeenCalled();
      expect(setIntervalSpy).not.toHaveBeenCalled();
    } finally {
      setIntervalSpy.mockRestore();
    }
  });

  it('plays step-a and step-b alternately on each step of the walk, and none after arrival', () => {
    // Scenario: Given a booted BootScene with sound on and the boy at his start x,
    // When the boy walks to a target and advanceBoyWalk runs once per frame until he arrives,
    // Then the step ids alternate step-a, step-b, and running advanceBoyWalk after arrival plays no new step.
    const boot = bootScene();
    boot.create();
    const startX = boot.boy.x;
    expect(startX).toBe(150);

    boot.walkTo(WALK_TARGET_X);
    const frames = walkUntilArrival(boot);
    expect(Math.abs(WALK_TARGET_X - boot.boy.x)).toBeLessThanOrEqual(ARRIVAL_PX);
    expect(frames).toBeGreaterThan(4);

    const ids = playedIds();
    expect(ids.length).toBeGreaterThanOrEqual(4);
    expect(ids.slice(0, 4)).toEqual(['step-a', 'step-b', 'step-a', 'step-b']);
    ids.forEach((id, index) => {
      expect(id).toBe(index % 2 === 0 ? 'step-a' : 'step-b');
    });

    const countAtArrival = ids.length;
    for (let i = 0; i < 5; i++) advanceBoyWalk(boot, FRAME_MS / 1000);
    expect(playedIds()).toHaveLength(countAtArrival);
  });

  it('plays no step sound during the walk when sound is off', () => {
    // Scenario: Given a booted BootScene with sound muted,
    // When the boy walks to a target and advanceBoyWalk runs until he arrives,
    // Then no audio source is started, so no step sound is heard.
    useUiStore.setState({ soundEnabled: false });
    const boot = bootScene();
    boot.create();

    boot.walkTo(WALK_TARGET_X);
    walkUntilArrival(boot);
    expect(Math.abs(WALK_TARGET_X - boot.boy.x)).toBeLessThanOrEqual(ARRIVAL_PX);

    expect(audioStarts).toHaveLength(0);
  });

  it('update drives advanceBoyWalk: a frame after a walk start moves the boy and ticks the stepper with 0.1 s', () => {
    // Scenario: Given a booted BootScene with the boy at x 150 and a walk started to x 350,
    // When BootScene.update(0, 100) runs once,
    // Then the boy has moved WALK_SPEED_PX_PER_S * 0.1 px toward the target and the stepper is ticked once with 0.1 s.
    const boot = bootScene();
    boot.create();
    boot.walkTo(WALK_TARGET_X);
    // The Stepper contract's walking-time call is tick(dtSeconds).
    const tick = vi.spyOn(boot.stepper, 'tick');

    boot.update(0, 100);

    expect(boot.boy.x).toBeCloseTo(150 + WALK_SPEED_PX_PER_S * 0.1);
    expect(tick).toHaveBeenCalledTimes(1);
    expect(tick).toHaveBeenCalledWith(0.1);
  });
});

describe('createStepper alternation, reset and mute', () => {
  beforeEach(() => {
    vi.mocked(play).mockClear();
    installFakeAudio();
    useUiStore.setState({ soundEnabled: true });
  });

  afterEach(() => {
    removeFakeAudio();
  });

  it('alternates step-a and step-b once per STEP_INTERVAL_S, starting with step-a', () => {
    // Scenario: Given a stepper with sound on,
    // When it is ticked by STEP_INTERVAL_S four times,
    // Then the played ids are step-a, step-b, step-a, step-b.
    const stepper = createStepper();
    for (let i = 0; i < 4; i++) stepper.tick(STEP_INTERVAL_S);
    expect(playedIds()).toEqual(['step-a', 'step-b', 'step-a', 'step-b']);
  });

  it('starts again with step-a after stop', () => {
    // Scenario: Given a stepper that has played step-a and step-b,
    // When stop is called and the stepper is ticked once more,
    // Then the next played id is step-a.
    const stepper = createStepper();
    stepper.tick(STEP_INTERVAL_S);
    stepper.tick(STEP_INTERVAL_S);
    stepper.stop();
    vi.mocked(play).mockClear();
    stepper.tick(STEP_INTERVAL_S);
    expect(playedIds()).toEqual(['step-a']);
  });

  it('plays nothing while muted', () => {
    // Scenario: Given a stepper with sound muted,
    // When it is ticked over three STEP_INTERVAL_S intervals,
    // Then no play call is made.
    useUiStore.setState({ soundEnabled: false });
    const stepper = createStepper();
    for (let i = 0; i < 3; i++) stepper.tick(STEP_INTERVAL_S);
    expect(playedIds()).toEqual([]);
  });
});

describe('BootScene update drives step sounds', () => {
  beforeEach(() => {
    vi.mocked(play).mockClear();
    installFakeAudio();
    useGameStore.setState({ state: makeState() });
    useSessionStore.getState().reset();
    useUiStore.setState({ soundEnabled: true });
  });

  afterEach(() => {
    for (const boot of booted.splice(0)) shutdown(boot);
    removeFakeAudio();
  });

  it('update drives step sounds: steps alternate while walking, stop on arrival or cancel, and are silent when muted', () => {
    // Scenario: Given a booted BootScene with sound on and a walk started to x 350,
    // When BootScene.update(0, 100) runs each frame while the boy walks,
    // Then the step ids alternate step-a, step-b; after the walk is cancelled or the boy has arrived, further update frames play nothing;
    // and with sound muted the same walk plays zero steps.
    const boot = bootScene();
    boot.create();
    boot.walkTo(WALK_TARGET_X);

    let frames = 0;
    while (playedIds().length < 4 && frames < MAX_FRAMES) {
      boot.update(0, FRAME_MS);
      frames++;
    }
    const ids = playedIds();
    expect(ids.length).toBeGreaterThanOrEqual(4);
    ids.forEach((id, index) => {
      expect(id).toBe(index % 2 === 0 ? 'step-a' : 'step-b');
    });
    expect(Math.abs(WALK_TARGET_X - boot.boy.x)).toBeGreaterThan(ARRIVAL_PX);

    // Cancel stops the walk: no further step is played by update.
    const countAtCancel = ids.length;
    cancelBoyWalk(boot.session);
    for (let i = 0; i < 10; i++) boot.update(0, FRAME_MS);
    expect(playedIds()).toHaveLength(countAtCancel);

    // Arrival stops the walk: a walk to the boy's own x arrives at once and plays nothing.
    boot.walkTo(boot.boy.x);
    for (let i = 0; i < 10; i++) boot.update(0, FRAME_MS);
    expect(playedIds()).toHaveLength(countAtCancel);
  });

  it('update plays zero steps while sound is muted', () => {
    // Scenario: Given a booted BootScene with sound muted and a walk started to x 350,
    // When BootScene.update(0, 100) runs each frame until the boy arrives,
    // Then no step sound is played.
    useUiStore.setState({ soundEnabled: false });
    const boot = bootScene();
    boot.create();
    boot.walkTo(WALK_TARGET_X);

    for (let i = 0; i < MAX_FRAMES && Math.abs(WALK_TARGET_X - boot.boy.x) > ARRIVAL_PX; i++) {
      boot.update(0, FRAME_MS);
    }
    expect(Math.abs(WALK_TARGET_X - boot.boy.x)).toBeLessThanOrEqual(ARRIVAL_PX);
    expect(playedIds()).toEqual([]);
  });
});
