import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '@game/state/gameState';
import { useGameStore } from '../src/store/gameStore';
import { BootScene } from '../src/phaser/BootScene';
import { phaserToReact } from '../src/phaser/events';
import type { SceneDef, WorldDef } from '@game/state/types';
import type { AssetManifest } from '@game/assets/manifest';
import type { SceneSpec } from '@game/content/schema';
import { scene, world } from '../src/runtime/content';
import { selectPendingWalk, startBoyWalk } from '../src/phaser/boyWalk';
import { performObjectAction } from '../src/runtime/objectActions';
import type { SceneObject } from '@game/entities/SceneObject';
import { walkTargetX } from '@game/engine/walkTarget';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// startBoyWalk is a spy; the rest of boyWalk stays real because BootScene imports its helpers from that module.
vi.mock('../src/phaser/boyWalk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/phaser/boyWalk')>();
  return { ...actual, startBoyWalk: vi.fn() };
});

// performObjectAction is a spy so the test can see whether the object's first action ran.
vi.mock('../src/runtime/objectActions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/runtime/objectActions')>();
  return { ...actual, performObjectAction: vi.fn(() => []) };
});

// Phaser is a browser canvas runtime; the scene needs Scene.events, the game-object factories
// used by effects and sprites, camera and scale, and the event-name constants.
vi.mock('phaser', () => {
  // Every fake game object returns itself from its chainable setters so Phaser call chains resolve.
  const fakeGameObject = (): Record<string, unknown> => {
    const obj: Record<string, unknown> = {};
    for (const method of ['setOrigin', 'setDepth', 'setScale', 'setDisplaySize', 'setAlpha', 'setInteractive', 'setVisible', 'setTint', 'clearTint', 'on', 'removeAllListeners']) {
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
        anims = { remove: vi.fn() };
        textures = { remove: vi.fn() };
        input = { keyboard: { on: vi.fn(), off: vi.fn() } };
        scale = { width: 320, height: 240 };
        cameras = { main: { off: vi.fn(), fadeIn: vi.fn() } };
        add = {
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
  };
  const manifest: AssetManifest = {
    version: 1,
    assets: [{ id: 'desk-img', path: 'desk.png', type: 'image' }],
  };
  const sceneSpec = scene as unknown as SceneSpec;
  return { world, scene, manifest, sceneSpec };
});

const makeState = () => createInitialState(world, scene);

describe('BootScene state reading', () => {
  beforeEach(() => {
    useGameStore.setState({ state: null });
  });

  it('readState returns the state currently held by the shared store', () => {
    const state = makeState();
    useGameStore.setState({ state });

    const boot = new BootScene();

    expect(boot.readState()).toBe(state);
  });

  it('calls onStateChange and returns the new reference when the store state changes after create()', () => {
    const first = makeState();
    const next = makeState();
    useGameStore.setState({ state: first });
    const boot = new BootScene();
    boot.create();
    const onStateChange = vi.spyOn(boot, 'onStateChange');

    useGameStore.setState({ state: next });

    expect(onStateChange).toHaveBeenCalled();
    expect(boot.readState()).toBe(next);
  });

  it('stops reacting to store changes after the SHUTDOWN callback runs', () => {
    useGameStore.setState({ state: makeState() });
    const boot = new BootScene();
    boot.create();
    const onStateChange = vi.spyOn(boot, 'onStateChange');
    const once = boot.events.once as unknown as ReturnType<typeof vi.fn>;
    const shutdownCall = once.mock.calls.find((call: unknown[]) => call[0] === 'shutdown');
    expect(shutdownCall).toBeDefined();
    const onShutdown = shutdownCall?.[1] as () => void;

    onShutdown();
    useGameStore.setState({ state: makeState() });

    expect(onStateChange).not.toHaveBeenCalled();
  });

  it('emits sceneReady on the phaserToReact bus during create()', () => {
    useGameStore.setState({ state: makeState() });
    const received = vi.fn();
    const off = phaserToReact.on('sceneReady', received);

    new BootScene().create();

    expect(received).toHaveBeenCalledWith({ sceneId: 'boot' });
    off();
  });
});

describe('bootScene object walk', () => {
  beforeEach(() => {
    vi.mocked(startBoyWalk).mockClear();
    vi.mocked(performObjectAction).mockClear();
  });

  // Desk spec: interactionBounds x 100 and width 40, so walkTargetX(desk) = 100 + 40 / 2 = 120.
  const deskSpec = {
    id: 'desk',
    position: { x: 50, y: 0 },
    interactionBounds: { x: 100, y: 0, width: 40, height: 20 },
    actions: [{ id: 'inspect' }],
  };
  const deskBounds = { x: 100, y: 0, width: 40, height: 20 };

  it('object walk calls startBoyWalk once with the clicked object and an arrival callback', () => {
    // Scenario: Given a BootScene with a desk whose walk target x is 120,
    // When the object walk starts, Then startBoyWalk is called once with the scene, the object and a function.
    const boot = new BootScene();
    const desk = { spec: deskSpec, isFocused: false } as unknown as SceneObject;

    boot.walkTo(desk);

    expect(walkTargetX(desk.spec)).toBe(120);
    expect(startBoyWalk).toHaveBeenCalledTimes(1);
    expect(startBoyWalk).toHaveBeenCalledWith(boot, desk, expect.any(Function));
  });

  it('the object walk never assigns boy.x itself', () => {
    // Scenario: Given a BootScene at x 0 with a spied boy.x setter,
    // When walkTo starts the object walk, Then no code in BootScene writes boy.x (startBoyWalk owns the walk).
    const boot = new BootScene();
    const desk = { spec: deskSpec, isFocused: false } as unknown as SceneObject;
    let boyX = 0;
    const boyXWrites = vi.fn();
    Object.defineProperty(boot.boy, 'x', {
      get: () => boyX,
      set: (value: number) => { boyXWrites(value); boyX = value; },
      configurable: true,
    });

    boot.walkTo(desk);

    expect(startBoyWalk).toHaveBeenCalledTimes(1);
    expect(boyXWrites).not.toHaveBeenCalled();
  });

  it('BootScene.walkTo passes the same target and onArrive to startBoyWalk and never calls the characters walk', () => {
    // Scenario: Given a BootScene with a character layer whose walk is a spy, and an onArrive callback,
    // When walkTo is called with the desk and that callback, Then startBoyWalk is called once with the same desk,
    // the same onArrive function, and the characters walk is never called.
    const boot = new BootScene();
    const desk = { spec: deskSpec, isFocused: false } as unknown as SceneObject;
    const onArrive = vi.fn();
    const characterWalk = vi.fn();
    (boot as unknown as { characters: unknown }).characters = {
      sprites: [],
      play: vi.fn(),
      walkTo: characterWalk,
      interactThenIdle: vi.fn(),
    };

    boot.walkTo(desk, onArrive);

    expect(startBoyWalk).toHaveBeenCalledTimes(1);
    expect(startBoyWalk).toHaveBeenCalledWith(boot, desk, onArrive);
    expect(characterWalk).not.toHaveBeenCalled();
  });

  it('the arrival callback skips the first action when arrivalActionRan is true', async () => {
    // Scenario: Given the real startBoyWalk whose walk completes at once (completeWalk runs the first action and sets arrivalActionRan),
    // When the walk arrives, Then the first action runs exactly once and interact plays once.
    const actual = await vi.importActual<typeof import('../src/phaser/boyWalk')>('../src/phaser/boyWalk');
    vi.mocked(startBoyWalk).mockImplementationOnce(actual.startBoyWalk);
    const boot = new BootScene();
    const desk = { spec: deskSpec, isFocused: false } as unknown as SceneObject;
    const interactThenIdle = vi.fn();
    // The character layer is a double with no walk: the walk is stepped by the scene's update, which moves boy.x.
    (boot as unknown as { characters: unknown }).characters = {
      sprites: [],
      play: vi.fn(),
      interactThenIdle,
    };
    selectPendingWalk(boot, 'desk', deskBounds);

    boot.walkTo(desk);
    // 3 s at 60 px/s covers the 120 px walk, so advanceBoyWalk reaches the target and completes it.
    boot.update(0, 3000);

    expect(performObjectAction).toHaveBeenCalledTimes(1);
    expect(performObjectAction).toHaveBeenCalledWith('desk', 'inspect');
    expect(interactThenIdle).toHaveBeenCalledTimes(1);
  });

  it('the arrival callback runs the first action, then interact, then idle when arrivalActionRan is false', () => {
    // Scenario: Given an object walk whose arrivalActionRan flag is false,
    // When the captured arrival callback runs, Then the first action runs, then interact, then idle.
    const boot = new BootScene();
    const desk = { spec: deskSpec, isFocused: false } as unknown as SceneObject;
    const interactThenIdle = vi.fn();
    const order: string[] = [];
    vi.mocked(performObjectAction).mockImplementation(() => { order.push('action'); return []; });
    interactThenIdle.mockImplementation(() => { order.push('interact-then-idle'); });
    // The character layer is a double: only interactThenIdle is observed here.
    (boot as unknown as { characters: unknown }).characters = { sprites: [], play: vi.fn(), interactThenIdle };
    // A click records the pending walk for the object, as the input layer does before startBoyWalk.
    selectPendingWalk(boot, 'desk', deskBounds);

    boot.walkTo(desk);
    const onArrive = vi.mocked(startBoyWalk).mock.calls[0][2];
    onArrive();

    expect(performObjectAction).toHaveBeenCalledTimes(1);
    expect(performObjectAction).toHaveBeenCalledWith('desk', 'inspect');
    expect(interactThenIdle).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['action', 'interact-then-idle']);
  });

  it('does not create the boyWalk controller during create or an object click', () => {
    // Scenario: Given a BootScene that is created and then receives one object click,
    // When the click starts the walk, Then the walk goes through startBoyWalk and BootScene
    // holds no boyWalkController: its source does not reference the controller and its module is gone.
    // boyWalkController.ts was removed in SG-1.7, so the controller cannot be mocked or imported here.
    useGameStore.setState({ state: makeState() });
    const boot = new BootScene();
    boot.create();
    const desk = { spec: deskSpec, isFocused: false } as unknown as SceneObject;

    boot.walkTo(desk);

    expect(startBoyWalk).toHaveBeenCalledTimes(1);
    const here = dirname(fileURLToPath(import.meta.url));
    const sceneSource = readFileSync(resolve(here, '../src/phaser/BootScene.ts'), 'utf8');
    expect(sceneSource).not.toMatch(/boyWalkController/);
    expect(existsSync(resolve(here, '../src/phaser/boyWalkController.ts'))).toBe(false);
  });

  it('object arrival action runs exactly once when arrival fires twice', () => {
    // Scenario: Given an object walk with a pending desk click,
    // When the captured arrival callback fires twice, Then the object action runs exactly once.
    const boot = new BootScene();
    const desk = { spec: deskSpec, isFocused: false } as unknown as SceneObject;
    (boot as unknown as { characters: unknown }).characters = { sprites: [], play: vi.fn(), interactThenIdle: vi.fn() };
    selectPendingWalk(boot, 'desk', deskBounds);

    boot.walkTo(desk);
    const onArrive = vi.mocked(startBoyWalk).mock.calls[0][2];
    onArrive();
    onArrive();

    expect(performObjectAction).toHaveBeenCalledTimes(1);
    expect(performObjectAction).toHaveBeenCalledWith('desk', 'inspect');
  });
});
