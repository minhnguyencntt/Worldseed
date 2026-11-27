import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { BootScene } from '../src/phaser/BootScene';
import { stepBoyWalkX, WALK_SPEED } from '../src/phaser/boyWalk';
import { performObjectAction } from '../src/runtime/objectActions';
import { walkTargetX } from '@game/engine/walkTarget';
import type { SceneObject } from '@game/entities/SceneObject';
import type { ObjectBounds } from '../src/phaser/events';
import type { SceneDef, WorldDef } from '@game/state/types';
import type { AssetManifest } from '@game/assets/manifest';
import type { SceneSpec } from '@game/content/schema';

// The action runner is replaced by a spy so the test counts its calls and orders them against the animation.
vi.mock('../src/runtime/objectActions', () => ({
  performObjectAction: vi.fn(),
}));

// Phaser is a browser canvas runtime; the scene only needs the members BootScene touches in its constructor.
vi.mock('phaser', () => ({
  default: {
    Scene: class {
      events = { once: vi.fn() };
      tweens = { killAll: vi.fn() };
      anims = { remove: vi.fn() };
      textures = { remove: vi.fn() };
      input = { keyboard: { on: vi.fn(), off: vi.fn() } };
      scale = { width: 320, height: 240 };
      cameras = { main: { off: vi.fn(), fadeIn: vi.fn() } };
      add = {
        rectangle: vi.fn(() => ({})),
        image: vi.fn(() => ({})),
        text: vi.fn(() => ({})),
        particles: vi.fn(() => ({})),
      };
    },
    Scenes: { Events: { SHUTDOWN: 'shutdown' } },
    Cameras: { Scene2D: { Events: { FADE_OUT_COMPLETE: 'camerafadeoutcomplete' } } },
    Input: { Events: { POINTER_OVER: 'pointerover', POINTER_OUT: 'pointerout', POINTER_DOWN: 'pointerdown' } },
    Geom: { Rectangle: Object.assign(vi.fn(), { Contains: vi.fn() }) },
  },
}));

// Bundled content is read via import.meta.glob; the suite supplies a fixed world, scene with one clickable object, manifest and spec.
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
    flags: [],
  };
  const scene = {
    id: 'bedroom',
    title: 'Bedroom',
    openingDialogue: 'intro',
    dialogue: [],
    objects: [{ id: 'lamp', actions: [{ id: 'inspect' }] }],
    characters: [],
  } as unknown as SceneDef;
  const manifest = { version: 1, assets: [] } as unknown as AssetManifest;
  const sceneSpec = { id: 'bedroom' } as unknown as SceneSpec;
  return { world, scene, manifest, sceneSpec };
});

const TICK_MS = 100;
const START_X = 0;
const TARGET_X = 120; // 120 px away at WALK_SPEED = 60 px per second: two seconds of walking.

// The walk driver and the boy's walk mover are private to BootScene; the test reads them the way the input layer does.
type WalkDriverLike = {
  select(id: string, bounds: ObjectBounds): void;
  setTarget(x: number): void;
  start(target: SceneObject, onArrive: () => void): void;
  arrive(target: SceneObject): void;
};

describe('bootSceneArrival', () => {
  let timer: ReturnType<typeof setInterval> | null = null;
  let log: string[];

  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(performObjectAction).mockReset();
    log = [];
    vi.mocked(performObjectAction).mockImplementation((objectId: string, actionId: string) => {
      log.push(`performObjectAction:${objectId}:${actionId}`);
      return [];
    });
  });

  afterEach(() => {
    if (timer) clearInterval(timer);
    timer = null;
    vi.useRealTimers();
  });

  // Builds a BootScene whose Phaser walk tween is a fake that steps the boy on the fake clock at WALK_SPEED.
  function setUpScene(): { boot: BootScene; walkDriver: WalkDriverLike; target: SceneObject } {
    const boot = new BootScene();
    boot.boy.x = START_X;

    const walkTo = (toX: number, onArrive: () => void): void => {
      if (timer) clearInterval(timer);
      timer = setInterval(() => {
        boot.boy.x = stepBoyWalkX(boot.boy.x, toX, TICK_MS / 1000);
        if (boot.boy.x === toX) {
          if (timer) clearInterval(timer);
          timer = null;
          onArrive();
        }
      }, TICK_MS);
    };

    // The character adapter: its walk is the fake tween above, and every animation call is recorded in order.
    const characters = {
      walkTo,
      play: vi.fn((_target: string, name: string, _onComplete?: () => void) => {
        log.push(`play:${name}`);
      }),
      interactThenIdle: vi.fn(() => {
        log.push('interact');
      }),
      dispose: vi.fn(),
    };
    (boot as unknown as { characters: unknown }).characters = characters;

    const target = { spec: { id: 'lamp', position: { x: TARGET_X, y: 0 } } } as unknown as SceneObject;
    const walkDriver = (boot as unknown as { walkDriver: WalkDriverLike }).walkDriver;
    return { boot, walkDriver, target };
  }

  // Starts the walk the way the input layer does on a click: select the object, set the target x, then start with arrive.
  function clickObject(walkDriver: WalkDriverLike, target: SceneObject): void {
    const bounds = { x: 0, y: 0, width: 10, height: 10 } as unknown as ObjectBounds;
    walkDriver.select(target.spec.id, bounds);
    walkDriver.setTarget(walkTargetX(target.spec));
    walkDriver.start(target, () => walkDriver.arrive(target));
  }

  it('Given a walk to an object 120 px away, When one second passes, Then performObjectAction has not been called yet', () => {
    // Scenario: Given a walk to x 120 at 60 px/s, When 1 second elapses, Then performObjectAction is called zero times.
    const { boot, walkDriver, target } = setUpScene();
    clickObject(walkDriver, target);

    vi.advanceTimersByTime(1000);

    expect(boot.boy.x).toBeCloseTo(WALK_SPEED * 1, 5);
    expect(performObjectAction).toHaveBeenCalledTimes(0);
    expect(log).not.toContain('interact');
  });

  it('Given the boy reaches the target x, When the walk completes, Then performObjectAction is called exactly once with the object id', () => {
    // Scenario: Given the boy walks to the target x, When he arrives, Then performObjectAction is called once with the clicked object id.
    const { boot, walkDriver, target } = setUpScene();
    clickObject(walkDriver, target);

    vi.advanceTimersByTime(2000);

    expect(boot.boy.x).toBe(TARGET_X);
    expect(performObjectAction).toHaveBeenCalledTimes(1);
    expect(performObjectAction).toHaveBeenCalledWith('lamp', 'inspect');
  });

  it('Given the boy arrives, When the arrival runs, Then performObjectAction is recorded before the interact animation', () => {
    // Scenario: Given an arrival at the target x, When the arrival runs, Then the action call index is lower than the interact call index.
    const { walkDriver, target } = setUpScene();
    clickObject(walkDriver, target);

    vi.advanceTimersByTime(2000);

    const actionIndex = log.indexOf('performObjectAction:lamp:inspect');
    const interactIndex = log.indexOf('interact');
    expect(actionIndex).toBeGreaterThanOrEqual(0);
    expect(interactIndex).toBeGreaterThanOrEqual(0);
    expect(actionIndex).toBeLessThan(interactIndex);
    expect(log.filter((entry) => entry === 'interact')).toHaveLength(1);
  });
});
