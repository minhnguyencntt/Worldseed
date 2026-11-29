import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BootScene } from '../src/phaser/BootScene';
import * as boyWalk from '../src/phaser/boyWalk';
import { phaserToReact } from '../src/phaser/events';
import { performObjectAction } from '../src/runtime/objectActions';
import { play } from '../src/runtime/sfx';
import { useGameStore } from '../src/store/gameStore';
import { useSessionStore } from '../src/store/sessionStore';
import { walkTargetX } from '@game/engine/walkTarget';
import type { SceneObject } from '@game/entities/SceneObject';
import type { ObjectBounds } from '../src/phaser/events';
import type { SceneDef, WorldDef } from '@game/state/types';
import type { AssetManifest } from '@game/assets/manifest';
import type { SceneSpec } from '@game/content/schema';

// The boy's walk is replaced by a spy (a no-op mock of startBoyWalk) so the test decides when arrival fires.
// Every other export of boyWalk stays real, so BootScene's arrival code runs unchanged.
vi.mock('../src/phaser/boyWalk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/phaser/boyWalk')>()),
  startBoyWalk: vi.fn(),
}));

// The action runner is replaced by a spy so the test counts its calls and orders them against the animation.
vi.mock('../src/runtime/objectActions', () => ({
  performObjectAction: vi.fn(),
}));

// The sound player is replaced by a spy so the test can assert that arrival plays no sound.
vi.mock('../src/runtime/sfx', () => ({
  play: vi.fn(),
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

const TARGET_X = 120;

// The walk driver is private to BootScene; the test reads it the way the input layer does.
type WalkDriverLike = {
  select(id: string, bounds: ObjectBounds): void;
  setTarget(x: number): void;
  walkToX(x: number): void;
  clearPendingWalk(): void;
  start(target: SceneObject, onArrive: () => void): void;
  arrive(target: SceneObject): void;
};

const startBoyWalkSpy = () => vi.mocked(boyWalk.startBoyWalk);

// The real startBoyWalk, used by the walk tests below so the boy actually walks step by step.
let realStartBoyWalk: typeof boyWalk.startBoyWalk;

describe('bootSceneArrival', () => {
  let log: string[];

  beforeEach(() => {
    vi.clearAllMocks();
    log = [];
    vi.mocked(performObjectAction).mockImplementation((objectId: string, actionId: string) => {
      log.push(`action:${objectId}:${actionId}`);
      return [];
    });
  });

  // Builds a BootScene with a fake character layer, and a lamp target whose walk x is 120.
  // The characters' play completes the interact clip at once, as a finished tween does.
  function setUpScene(): { boot: BootScene; walkDriver: WalkDriverLike; target: SceneObject } {
    const boot = new BootScene();
    boot.boy.x = 0;
    const characters = {
      play: vi.fn((_target: string, name: string, onComplete?: () => void) => {
        if (name === 'interact') {
          log.push('interact');
          onComplete?.();
        } else if (name === 'idle') {
          log.push('idle');
        }
      }),
      dispose: vi.fn(),
    };
    (boot as unknown as { characters: unknown }).characters = characters;
    const target = { spec: { id: 'lamp', position: { x: TARGET_X, y: 0 } } } as unknown as SceneObject;
    const walkDriver = (boot as unknown as { walkDriver: WalkDriverLike }).walkDriver;
    return { boot, walkDriver, target };
  }

  // Starts the walk the way the input layer does on a click: select the object, set its walk x, then start with arrive.
  function clickObject(walkDriver: WalkDriverLike, target: SceneObject): void {
    const bounds = { x: 0, y: 0, width: 10, height: 10 } as unknown as ObjectBounds;
    walkDriver.select(target.spec.id, bounds);
    walkDriver.setTarget(walkTargetX(target.spec));
    walkDriver.start(target, () => walkDriver.arrive(target));
  }

  it('arrival_calls_start_boy_walk: Given an object click, When BootScene starts the walk, Then startBoyWalk is called once with the scene, the object whose walk x is 120, and an arrival callback', () => {
    const { boot, walkDriver, target } = setUpScene();
    expect(walkTargetX(target.spec)).toBe(TARGET_X);

    clickObject(walkDriver, target);

    expect(startBoyWalkSpy()).toHaveBeenCalledTimes(1);
    expect(startBoyWalkSpy()).toHaveBeenCalledWith(boot, target, expect.any(Function));
  });

  it('arrival_runs_no_action_then_interact_then_idle: Given an object walk, When the boy arrives, Then no action runs and only interact then idle play', () => {
    // Arrival no longer runs the object action; the ObjectOverlay button is the only caller (see boyWalk.ts).
    const { walkDriver, target } = setUpScene();
    clickObject(walkDriver, target);

    // The captured third argument of the startBoyWalk call is the arrival callback; fire it.
    const onArrive = startBoyWalkSpy().mock.calls[0]![2] as () => void;
    onArrive();

    expect(performObjectAction).toHaveBeenCalledTimes(0);
    expect(log).toEqual(['interact', 'idle']);
  });

  it('arrival runs no action, adds no story line and plays no sound: Given an object walk, When the boy arrives, Then performObjectAction is not called, the story log length is unchanged and play is not called', () => {
    useSessionStore.setState({ storyLog: [] });
    const { walkDriver, target } = setUpScene();
    const storyLogBefore = useSessionStore.getState().storyLog.length;
    clickObject(walkDriver, target);

    // The captured third argument of the startBoyWalk call is the arrival callback; fire it.
    const onArrive = startBoyWalkSpy().mock.calls[0]![2] as () => void;
    onArrive();

    expect(performObjectAction).not.toHaveBeenCalled();
    expect(useSessionStore.getState().storyLog.length).toBe(storyLogBefore);
    expect(play).not.toHaveBeenCalled();
  });

  describe('menu opens once after arrival', () => {
    let clicks: Array<{ id: string }>;
    let offClick: () => void;

    // Steps the walk in 0.1 s increments until the boy has reached his target and the walk has finished.
    function finishWalk(boot: BootScene): void {
      for (let step = 0; step < 200; step++) boyWalk.advanceBoyWalk(boot, 0.1);
    }

    beforeAll(async () => {
      realStartBoyWalk = (
        await vi.importActual<typeof import('../src/phaser/boyWalk')>('../src/phaser/boyWalk')
      ).startBoyWalk;
    });

    beforeEach(() => {
      vi.mocked(boyWalk.startBoyWalk).mockImplementation(realStartBoyWalk);
      useGameStore.setState({ focusedObjectId: null });
      useSessionStore.setState({ storyLog: [] });
      clicks = [];
      offClick = phaserToReact.on('objectClick', (payload) => {
        clicks.push(payload);
      });
    });

    afterEach(() => {
      offClick();
      vi.mocked(boyWalk.startBoyWalk).mockReset();
    });

    it('menu opens once after arrival and no action runs: Given an object click, When the boy walks step by step, Then no objectClick and no active object until arrival, then one objectClick with no story line, no sound and no action', () => {
      const { boot, walkDriver, target } = setUpScene();
      clickObject(walkDriver, target);

      let playBeforeArrival = 0;
      let storyBeforeArrival = 0;
      for (let step = 0; step < 200 && clicks.length === 0; step++) {
        playBeforeArrival = vi.mocked(play).mock.calls.length;
        storyBeforeArrival = useSessionStore.getState().storyLog.length;
        boyWalk.advanceBoyWalk(boot, 0.1);
        if (clicks.length === 0) expect(useGameStore.getState().focusedObjectId).toBeNull();
      }

      expect(clicks.map((c) => c.id)).toEqual(['lamp']);
      expect(useGameStore.getState().focusedObjectId).toBe('lamp');
      // Arrival alone adds no story line and plays no sound, and runs no action.
      expect(vi.mocked(play).mock.calls.length).toBe(playBeforeArrival);
      expect(useSessionStore.getState().storyLog.length).toBe(storyBeforeArrival);
      expect(performObjectAction).not.toHaveBeenCalled();

      // Once arrived, further frames emit no second objectClick.
      boyWalk.advanceBoyWalk(boot, 0.1);
      expect(clicks).toHaveLength(1);
    });

    it('retargeted walk cancels the first arrival: Given a walk to object A, When the boy takes one step and the player clicks the floor, Then the walk finishes at the floor and objectClick is never emitted for A', () => {
      const { boot, walkDriver, target } = setUpScene();
      clickObject(walkDriver, target);
      boyWalk.advanceBoyWalk(boot, 0.1);

      walkDriver.clearPendingWalk();
      walkDriver.walkToX(40);
      finishWalk(boot);

      expect(boot.boy.x).toBe(40);
      expect(clicks.some((c) => c.id === 'lamp')).toBe(false);
      expect(clicks).toHaveLength(0);
    });

    it('retargeted walk cancels the first arrival: Given a walk to object A, When the boy takes one step and the player clicks object B, Then objectClick is never emitted for A and B arrives once', () => {
      const { boot, walkDriver, target } = setUpScene();
      const other = { spec: { id: 'desk', position: { x: 200, y: 0 } } } as unknown as SceneObject;
      clickObject(walkDriver, target);
      boyWalk.advanceBoyWalk(boot, 0.1);

      clickObject(walkDriver, other);
      finishWalk(boot);

      expect(clicks.some((c) => c.id === 'lamp')).toBe(false);
      expect(clicks.map((c) => c.id)).toEqual(['desk']);
    });
  });
});
