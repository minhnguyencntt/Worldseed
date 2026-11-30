import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '@game/state/gameState';
import { useGameStore } from '../src/store/gameStore';
import { BootScene } from '../src/phaser/BootScene';
import { phaserToReact } from '../src/phaser/events';
import type { SceneDef, WorldDef } from '@game/state/types';
import type { AssetManifest } from '@game/assets/manifest';
import type { SceneSpec } from '@game/content/schema';
import { scene, world } from '../src/runtime/content';
import { advanceBoyWalk, ARRIVAL_PX, clampFloorX, getPendingWalk, selectPendingWalk, setPendingWalkX, startBoyWalk, WALK_SPEED_PX_PER_S } from '../src/phaser/boyWalk';
import { screenToGame } from '../src/phaser/pointerMapping';
import { GAME_HEIGHT, GAME_WIDTH } from '../src/phaser/config';
import { performObjectAction } from '../src/runtime/objectActions';
import type { SceneObject } from '@game/entities/SceneObject';
import { walkTargetX } from '@game/engine/walkTarget';
import { useSessionStore } from '../src/store/sessionStore';
import { useUiStore } from '../src/store/uiStore';
import { createAutosaver, notifySession, SAVE_DELAY_MS, setActiveAutosaver } from '../src/runtime/sessionAutosave';
import { writeSession, type SessionSnapshot } from '../src/runtime/sessionSnapshot';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TUNE_VOLUME } from '../src/phaser/tuneGuard';
import { play } from '../src/runtime/sfx';
import { createInputLayer } from '../src/phaser/input';
import { FLOOR_TOP_Y, FLOOR_BOTTOM_Y } from '../src/layout/roomLayout';

// The sound manager is a fake: play is a spy, so the test can count the action sound requests.
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));

// startBoyWalk is a spy; the rest of boyWalk stays real because BootScene imports its helpers from that module.
vi.mock('../src/phaser/boyWalk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/phaser/boyWalk')>();
  return { ...actual, startBoyWalk: vi.fn() };
});

// notifySession keeps its real behaviour and is a spy, so the arrival test can see that an autosave was requested.
vi.mock('../src/runtime/sessionAutosave', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/runtime/sessionAutosave')>();
  return { ...actual, notifySession: vi.fn(actual.notifySession) };
});

// writeSession is a fake storage write: no localStorage is touched, and the burst test counts its calls.
vi.mock('../src/runtime/sessionSnapshot', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/runtime/sessionSnapshot')>();
  return { ...actual, writeSession: vi.fn() };
});

// createInputLayer is a spy so the test can see which canvas BootScene passes to the input layer.
vi.mock('../src/phaser/input', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/phaser/input')>();
  return { ...actual, createInputLayer: vi.fn(actual.createInputLayer) };
});

// performObjectAction is a spy so the test can see whether the object's first action ran.
vi.mock('../src/runtime/objectActions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/runtime/objectActions')>();
  return { ...actual, performObjectAction: vi.fn(() => []) };
});

// Holds the play spy of every character:boy-sheet sprite the scene double creates. BootScene rebinds
// play while createCharacters runs, so the original spy is captured at creation time.
const boyPlaySpies = vi.hoisted(() => [] as Array<ReturnType<typeof vi.fn>>);

// Phaser is a browser canvas runtime; the scene needs Scene.events, the game-object factories
// used by effects and sprites, camera and scale, and the event-name constants.
vi.mock('phaser', () => {
  // Every fake game object returns itself from its chainable setters so Phaser call chains resolve.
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
        // The game canvas is read for the pointer-to-floor mapping; a real Phaser scene always has it.
        game = { canvas: { getBoundingClientRect: vi.fn(() => ({ left: 0, top: 0, width: 320, height: 240 })) } };
        tweens = { killAll: vi.fn() };
        anims = { remove: vi.fn(), exists: vi.fn(() => false), create: vi.fn(), generateFrameNumbers: vi.fn(() => []) };
        textures = { remove: vi.fn(), exists: vi.fn(() => true) };
        input = { keyboard: { on: vi.fn(), off: vi.fn() } };
        scale = { width: 320, height: 240 };
        cameras = { main: { off: vi.fn(), fadeIn: vi.fn() } };
        add = {
          sprite: vi.fn((_x: number, _y: number, key: string) => {
            const obj = fakeGameObject();
            if (key === 'character:boy-sheet') boyPlaySpies.push(obj.play as ReturnType<typeof vi.fn>);
            return obj;
          }),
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
    // The boy's default x is 150; a saved x must replace it on create.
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

describe('BootScene boy state hook', () => {
  beforeEach(() => {
    useGameStore.setState({ state: makeState() });
  });

  afterEach(() => {
    delete (window as unknown as { __boyState?: unknown }).__boyState;
  });

  it('exposes and removes boy state hook', () => {
    // Scenario: Given a created BootScene whose boy is moved to x 300,
    // When window.__boyState is read, Then x is 300 with facing and animation key present,
    // and after the SHUTDOWN callback runs the property is undefined.
    const boot = new BootScene();
    boot.create();
    boot.boy.x = 300;
    // The sprite double has no animation manager; give it the current animation the hook reads.
    const sprite = (boot as unknown as { boySheetSprite(): { anims: unknown } | undefined }).boySheetSprite();
    expect(sprite).toBeDefined();
    if (sprite) sprite.anims = { currentAnim: { key: 'idle' } };

    const state = (window as unknown as { __boyState?: { x: number; facing: string; anim: string | undefined } }).__boyState;
    expect(state?.x).toBe(300);
    expect(state?.facing).toBe('right');
    expect(state?.anim).toBe('idle');

    const once = boot.events.once as unknown as ReturnType<typeof vi.fn>;
    const shutdownCall = once.mock.calls.find((call: unknown[]) => call[0] === 'shutdown');
    expect(shutdownCall).toBeDefined();
    const onShutdown = shutdownCall?.[1] as () => void;

    onShutdown();

    expect((window as unknown as { __boyState?: unknown }).__boyState).toBeUndefined();
  });
});

describe('BootScene __boyDebug hook', () => {
  beforeEach(() => {
    useGameStore.setState({ state: makeState() });
    vi.mocked(createInputLayer).mockClear();
  });

  afterEach(() => {
    delete (window as unknown as { __boyDebug?: unknown }).__boyDebug;
  });

  it('Given a created BootScene, when it is created, then the input layer gets the real game canvas and window.__boyDebug returns the boy state', () => {
    // Given a created BootScene whose boy is at x 300 facing right, playing the idle clip
    const boot = new BootScene();
    boot.create();
    boot.boy.x = 300;
    const sprite = (boot as unknown as { boySheetSprite(): { y?: number; anims: unknown } | undefined }).boySheetSprite();
    expect(sprite).toBeDefined();
    if (sprite) sprite.anims = { currentAnim: { key: 'idle' } };

    // Then createInputLayer receives the scene's game canvas, not null
    const gameCanvas = boot.game.canvas;
    expect(gameCanvas).toBeTruthy();
    expect(vi.mocked(createInputLayer)).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
      gameCanvas,
    );

    // And window.__boyDebug() returns {x, y, facing, clip} of the boy
    const debug = (window as unknown as { __boyDebug?: () => { x: number; y: unknown; facing: string; clip: string | undefined } }).__boyDebug;
    expect(debug).toBeDefined();
    expect(debug?.()).toEqual({ x: 300, y: sprite?.y, facing: 'right', clip: 'idle' });
  });
});

describe('bootScene object walk', () => {
  beforeEach(() => {
    vi.mocked(startBoyWalk).mockClear();
    vi.mocked(performObjectAction).mockClear();
  });

  // Desk spec: position x 50 and interactionBounds x 100 and width 40, so walkTargetX(desk) = 100 + 40 / 2 = 120.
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

  it('the arrival callback runs no object action and plays interact once when the walk completes', async () => {
    // Scenario: Given the real startBoyWalk whose walk completes at once,
    // When the walk arrives, Then performObjectAction is never called and interact plays once.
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
    // 3 s at 60 px/s covers the 170 px walk, so advanceBoyWalk reaches the target and completes it.
    boot.update(0, 3000);

    expect(performObjectAction).not.toHaveBeenCalled();
    expect(interactThenIdle).toHaveBeenCalledTimes(1);
  });

  it('the arrival callback plays interact then idle and runs no object action', () => {
    // Scenario: Given an object walk with a pending desk click,
    // When the captured arrival callback runs, Then no object action runs and interact then idle play.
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

    expect(performObjectAction).not.toHaveBeenCalled();
    expect(interactThenIdle).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['interact-then-idle']);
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

  it('object arrival runs no object action when arrival fires twice', () => {
    // Scenario: Given an object walk with a pending desk click,
    // When the captured arrival callback fires twice, Then no object action runs.
    const boot = new BootScene();
    const desk = { spec: deskSpec, isFocused: false } as unknown as SceneObject;
    (boot as unknown as { characters: unknown }).characters = { sprites: [], play: vi.fn(), interactThenIdle: vi.fn() };
    selectPendingWalk(boot, 'desk', deskBounds);

    boot.walkTo(desk);
    const onArrive = vi.mocked(startBoyWalk).mock.calls[0][2];
    onArrive();
    onArrive();

    expect(performObjectAction).not.toHaveBeenCalled();
  });

  it('new: arriveAt is silent: arrival calls no object action, plays no sfx and plays interact then idle', () => {
    // Scenario: Given an object walk with a pending desk click and a cleared sfx play spy,
    // When the arrival callback runs, Then performObjectAction and sfx play are each called 0 times,
    // and the interact-then-idle chain plays once.
    const boot = new BootScene();
    const desk = { spec: deskSpec, isFocused: false } as unknown as SceneObject;
    const interactThenIdle = vi.fn();
    (boot as unknown as { characters: unknown }).characters = { sprites: [], play: vi.fn(), interactThenIdle };
    selectPendingWalk(boot, 'desk', deskBounds);
    vi.mocked(play).mockClear();

    boot.walkTo(desk);
    const onArrive = vi.mocked(startBoyWalk).mock.calls[0][2];
    onArrive();

    expect(performObjectAction).toHaveBeenCalledTimes(0);
    expect(play).toHaveBeenCalledTimes(0);
    expect(interactThenIdle).toHaveBeenCalledTimes(1);
  });
});

describe('bootScene boy restore and position reporting', () => {
  // Desk spec: position x 50, walkTargetX(desk) = 100 + 40 / 2 = 120, the x the boy walks to.
  const deskSpec = {
    id: 'desk',
    position: { x: 50, y: 0 },
    interactionBounds: { x: 100, y: 0, width: 40, height: 20 },
    actions: [{ id: 'inspect' }],
  };
  const deskBounds = { x: 100, y: 0, width: 40, height: 20 };
  const desk = { spec: deskSpec, isFocused: false } as unknown as SceneObject;

  // The boy sprite's original play spy, the first one created from character:boy-sheet.
  const boyPlay = (): ReturnType<typeof vi.fn> => {
    const spy = boyPlaySpies[0];
    if (!spy) throw new Error('no sprite was added for character:boy-sheet');
    return spy;
  };

  beforeEach(() => {
    boyPlaySpies.length = 0;
    vi.mocked(startBoyWalk).mockClear();
    vi.mocked(notifySession).mockClear();
    vi.mocked(writeSession).mockClear();
    useSessionStore.getState().reset();
    useGameStore.setState({ state: makeState() });
  });

  it('restores boy x and facing from the session store', () => {
    // Scenario: Given a saved boy at x 123 facing left, When BootScene creates,
    // Then the boy is at x 123, faces left, and his idle clip plays.
    useSessionStore.setState({ boy: { x: 123, facing: 'left' } });
    const boot = new BootScene();

    boot.create();

    expect(boot.boy.x).toBe(123);
    expect(boot.boy.facing).toBe('left');
    expect(boyPlay()).toHaveBeenCalledWith({ key: 'idle', repeat: -1 });
  });

  it('reports x and facing on arrival', async () => {
    // Scenario: Given a walk to the desk (click area from x 100) from the boy at x 0,
    // When the walk arrives, Then the boy stops at the side stop 6 px left of the click area (x 94), the session store holds his x and facing and an autosave is requested.
    const actual = await vi.importActual<typeof import('../src/phaser/boyWalk')>('../src/phaser/boyWalk');
    vi.mocked(startBoyWalk).mockImplementationOnce(actual.startBoyWalk);
    const boot = new BootScene();
    (boot as unknown as { characters: unknown }).characters = { sprites: [], play: vi.fn(), interactThenIdle: vi.fn() };
    selectPendingWalk(boot, 'desk', deskBounds);

    boot.walkTo(desk);
    boot.update(0, 3000);

    expect(boot.boy.x).toBe(94);
    expect(useSessionStore.getState().boy).toEqual({ x: boot.boy.x, facing: boot.boy.facing });
    expect(notifySession).toHaveBeenCalled();
  });

  it('restores the boy at the x where he stopped, facing left', async () => {
    // Scenario: Given a BootScene that walks the boy left to x 37.5 through the real startBoyWalk and advanceBoyWalk,
    // When the walk ends and the autosave is flushed, and a fresh BootScene restores from the saved snapshot,
    // Then the stored x and the restored boy.x both equal the walked x, and the boy faces left.
    const actual = await vi.importActual<typeof import('../src/phaser/boyWalk')>('../src/phaser/boyWalk');
    vi.useFakeTimers();
    const fakeTarget = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
    const fakeDoc = { addEventListener: vi.fn(), removeEventListener: vi.fn(), visibilityState: 'visible' as const };
    const autosaver = createAutosaver({
      collect: () => ({ boy: useSessionStore.getState().boy }) as unknown as SessionSnapshot,
      target: fakeTarget,
      doc: fakeDoc,
    });
    setActiveAutosaver(autosaver);
    try {
      const walking = new BootScene();
      walking.create();
      const startX = walking.boy.x;
      // The character layer is a double with no walk: only the clip play is observed, the position comes from advanceBoyWalk.
      (walking as unknown as { characters: unknown }).characters = { sprites: [], play: vi.fn(), interactThenIdle: vi.fn() };
      vi.mocked(startBoyWalk).mockImplementationOnce(actual.startBoyWalk);

      walking.walkTo(37.5);
      // Each frame is 100 ms, so 60 px/s moves the boy 6 px per frame until advanceBoyWalk reaches the target.
      for (let frame = 0; frame < 1000 && walking.boy.x !== 37.5; frame++) walking.update(0, 100);
      const walkedX = walking.boy.x;

      expect(startX).toBe(150);
      expect(walkedX).toBe(37.5);
      expect(walking.boy.facing).toBe('left');
      expect(useSessionStore.getState().boy?.x).toBe(walkedX);
      expect(useSessionStore.getState().boy?.facing).toBe('left');

      autosaver.flush();
      const saved = vi.mocked(writeSession).mock.calls.at(-1)?.[0] as SessionSnapshot | undefined;
      expect(saved?.boy).toEqual({ x: walkedX, facing: 'left' });

      // Reload: the session store is rebuilt from the saved snapshot, then a fresh scene restores from it.
      useSessionStore.getState().reset();
      useSessionStore.getState().setSession({ boy: saved?.boy ?? null });
      const freshScene = new BootScene();
      freshScene.create();

      expect(freshScene.boy.x).toBe(walkedX);
      expect(freshScene.boy.facing).toBe('left');
    } finally {
      autosaver.dispose();
      setActiveAutosaver(null);
      vi.useRealTimers();
    }
  });

  it('writes the session once for three arrivals within the save window', async () => {
    // Scenario: Given an autosaver with the real debounce, When three walks arrive within 5000 ms,
    // Then nothing is written until SAVE_DELAY_MS after the last arrival, and then exactly once.
    const actual = await vi.importActual<typeof import('../src/phaser/boyWalk')>('../src/phaser/boyWalk');
    vi.useFakeTimers();
    const fakeTarget = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
    const fakeDoc = { addEventListener: vi.fn(), removeEventListener: vi.fn(), visibilityState: 'visible' as const };
    const autosaver = createAutosaver({
      collect: () => ({ boy: useSessionStore.getState().boy }) as unknown as SessionSnapshot,
      target: fakeTarget,
      doc: fakeDoc,
    });
    setActiveAutosaver(autosaver);
    try {
      const boot = new BootScene();
      (boot as unknown as { characters: unknown }).characters = { sprites: [], play: vi.fn(), interactThenIdle: vi.fn() };
      for (let arrival = 0; arrival < 3; arrival++) {
        vi.mocked(startBoyWalk).mockImplementationOnce(actual.startBoyWalk);
        boot.walkTo(desk);
        boot.update(0, 3000);
        vi.advanceTimersByTime(1000);
      }

      expect(notifySession).toHaveBeenCalledTimes(3);
      expect(writeSession).not.toHaveBeenCalled();

      vi.advanceTimersByTime(SAVE_DELAY_MS);

      expect(writeSession).toHaveBeenCalledTimes(1);
    } finally {
      autosaver.dispose();
      setActiveAutosaver(null);
      vi.useRealTimers();
    }
  });
});

describe('tune', () => {
  const TUNE_KEY = 'audio:tune-bedroom';

  // Fake Phaser sound object: play, stop, pause and resume flip isPlaying and isPaused the way Phaser's sound objects do.
  type FakeTune = {
    key: string;
    isPlaying: boolean;
    isPaused: boolean;
    play: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    pause: ReturnType<typeof vi.fn>;
    resume: ReturnType<typeof vi.fn>;
  };
  const makeTune = (key: string): FakeTune => {
    const tune: FakeTune = {
      key,
      isPlaying: false,
      isPaused: false,
      play: vi.fn(),
      stop: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
    };
    tune.play.mockImplementation(() => {
      tune.isPlaying = true;
      tune.isPaused = false;
      return tune;
    });
    tune.stop.mockImplementation(() => {
      tune.isPlaying = false;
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

  // Fake Phaser sound manager: add creates and remembers a sound object, get returns the remembered one,
  // and getAll returns every remembered sound with the key as an array, as Phaser's BaseSoundManager does.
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

  // Every scene a test boots is shut down after it, so store subscriptions from one test do not reach the next.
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

  beforeEach(() => {
    useGameStore.setState({ state: makeState() });
    useSessionStore.getState().reset();
    useUiStore.setState({ soundEnabled: true });
  });

  afterEach(() => {
    for (const boot of booted.splice(0)) shutdown(boot);
  });

  it('create with started and soundEnabled true adds and plays audio:tune-bedroom looping, once', () => {
    // Scenario: Given the session has started and sound is enabled,
    // When BootScene creates, Then the tune is added and played once with loop true.
    useSessionStore.setState({ started: true });
    const soundManager = makeSoundManager();
    const boot = bootScene(soundManager);

    boot.create();

    expect(soundManager.add).toHaveBeenCalledTimes(1);
    expect(soundManager.add).toHaveBeenCalledWith(TUNE_KEY, expect.objectContaining({ loop: true }));
    const tune = soundManager.tunes.get(TUNE_KEY);
    expect(tune?.play).toHaveBeenCalledTimes(1);
    expect(tune?.play).toHaveBeenCalledWith(expect.objectContaining({ loop: true }));
  });

  it('started false plays nothing on create, and flipping started to true plays the tune once', () => {
    // Scenario: Given the session has not started (before BEGIN),
    // When BootScene creates, Then no tune is played; When started becomes true, Then the tune plays once.
    const soundManager = makeSoundManager();
    const boot = bootScene(soundManager);

    boot.create();

    expect(soundManager.add).not.toHaveBeenCalled();
    expect(soundManager.tunes.get(TUNE_KEY)).toBeUndefined();

    useSessionStore.setState({ started: true });

    const tune = soundManager.tunes.get(TUNE_KEY);
    expect(tune?.play).toHaveBeenCalledTimes(1);
    expect(tune?.play).toHaveBeenCalledWith(expect.objectContaining({ loop: true }));
  });

  it('BEGIN starts one looping tune and page load none', () => {
    // Scenario: Given the session has not started, When BootScene creates (page load), Then no tune is added;
    // When BEGIN flips started, Then exactly one tune is added with loop true and TUNE_VOLUME,
    // and the BEGIN handler is subscribed once during create.
    useSessionStore.setState({ started: false });
    const soundManager = makeSoundManager();
    const boot = bootScene(soundManager);
    const subscribe = vi.spyOn(useSessionStore, 'subscribe');

    boot.create();
    const sessionSubscriptions = subscribe.mock.calls.length;
    subscribe.mockRestore();

    expect(soundManager.add).not.toHaveBeenCalled();

    useSessionStore.setState({ started: true });

    expect(soundManager.add).toHaveBeenCalledTimes(1);
    expect(soundManager.add).toHaveBeenCalledWith(TUNE_KEY, { loop: true, volume: TUNE_VOLUME });
    expect(soundManager.tunes.get(TUNE_KEY)?.play).toHaveBeenCalledTimes(1);
    expect(sessionSubscriptions).toBe(1);
  });

  it('two scenes subscribing to the stores start one tune', () => {
    // Scenario: Given two BootScene instances sharing one fake sound manager with sound enabled,
    // When both run create and BEGIN flips started, Then the tune is added once and played once;
    // When both scenes shut down and sound is toggled and BEGIN is pressed again, Then nothing is added or played; the mute pauses the one tune and the unmute resumes it.
    useUiStore.setState({ soundEnabled: true });
    useSessionStore.setState({ started: false });
    const soundManager = makeSoundManager();
    const first = bootScene(soundManager);
    const second = bootScene(soundManager);

    first.create();
    second.create();
    useSessionStore.setState({ started: true });

    expect(soundManager.add).toHaveBeenCalledTimes(1);
    expect(soundManager.add).toHaveBeenCalledWith(TUNE_KEY, { loop: true, volume: TUNE_VOLUME });
    const tune = soundManager.tunes.get(TUNE_KEY);
    expect(tune?.play).toHaveBeenCalledTimes(1);

    // Both scenes are shut down here, so the afterEach hook must not shut them down a second time.
    shutdown(first);
    shutdown(second);
    booted.splice(0);
    soundManager.add.mockClear();
    tune?.play.mockClear();
    tune?.pause.mockClear();
    tune?.resume.mockClear();

    useUiStore.setState({ soundEnabled: false });
    useUiStore.setState({ soundEnabled: true });
    useSessionStore.getState().reset();
    useSessionStore.setState({ started: true });

    expect(soundManager.add).not.toHaveBeenCalled();
    expect(tune?.play).not.toHaveBeenCalled();
    expect(tune?.pause).toHaveBeenCalledTimes(1);
    expect(tune?.resume).toHaveBeenCalledTimes(1);
  });

  it('calling create twice keeps a single playing instance of the tune', () => {
    // Scenario: Given the tune is already playing after create,
    // When create runs again on the same sound manager, Then the sound is not added or played a second time.
    useSessionStore.setState({ started: true });
    const soundManager = makeSoundManager();
    const boot = bootScene(soundManager);

    boot.create();
    boot.create();

    const playing = [...soundManager.tunes.values()].filter((tune) => tune.isPlaying);
    expect(playing).toHaveLength(1);
    expect(soundManager.add).toHaveBeenCalledTimes(1);
    expect(soundManager.tunes.get(TUNE_KEY)?.play).toHaveBeenCalledTimes(1);
  });

  it('with soundEnabled false create does not play the tune', () => {
    // Scenario: Given the session has started but sound is disabled,
    // When BootScene creates, Then no tune is added or played.
    useSessionStore.setState({ started: true });
    useUiStore.setState({ soundEnabled: false });
    const soundManager = makeSoundManager();
    const boot = bootScene(soundManager);

    boot.create();

    expect(soundManager.add).not.toHaveBeenCalled();
    expect(soundManager.tunes.get(TUNE_KEY)).toBeUndefined();
  });

  it('turning soundEnabled off while the tune plays pauses that same instance', () => {
    // Scenario: Given the tune is playing after create,
    // When soundEnabled is set to false, Then the same tune instance is paused, not stopped.
    useSessionStore.setState({ started: true });
    const soundManager = makeSoundManager();
    const boot = bootScene(soundManager);
    boot.create();
    const tune = soundManager.tunes.get(TUNE_KEY);
    expect(tune?.isPlaying).toBe(true);

    useUiStore.setState({ soundEnabled: false });

    expect(tune?.pause).toHaveBeenCalledTimes(1);
    expect(tune?.stop).not.toHaveBeenCalled();
    expect(tune?.isPlaying).toBe(false);
    expect(tune?.isPaused).toBe(true);
  });

  it('turning soundEnabled back on resumes the same tune instance and adds no new sound', () => {
    // Scenario: Given the tune was started and then muted,
    // When soundEnabled is set to true again, Then the same tune instance is resumed and no sound is added.
    useSessionStore.setState({ started: true });
    const soundManager = makeSoundManager();
    const boot = bootScene(soundManager);
    boot.create();
    const tune = soundManager.tunes.get(TUNE_KEY);
    useUiStore.setState({ soundEnabled: false });

    useUiStore.setState({ soundEnabled: true });

    expect(soundManager.tunes.get(TUNE_KEY)).toBe(tune);
    expect(tune?.resume).toHaveBeenCalledTimes(1);
    expect(tune?.isPlaying).toBe(true);
    expect(soundManager.add).toHaveBeenCalledTimes(1);
    expect(tune?.play).toHaveBeenCalledTimes(1);
  });

  it('startTune adds exactly one TUNE_KEY sound, and a restart (create then startTune again) still adds one', () => {
    // Scenario: Given sound is enabled and the scene has not created a tune yet,
    // When startTune runs, Then one TUNE_KEY sound is added;
    // When the scene restarts (create then startTune again), Then still exactly one TUNE_KEY sound exists.
    const soundManager = makeSoundManager();
    const boot = bootScene(soundManager);
    const startTune = (boot as unknown as { startTune: () => void }).startTune.bind(boot);

    startTune();

    const addsAfterStart = soundManager.add.mock.calls.filter(([key]) => key === TUNE_KEY);
    expect(addsAfterStart).toHaveLength(1);

    boot.create();
    startTune();

    const addsAfterRestart = soundManager.add.mock.calls.filter(([key]) => key === TUNE_KEY);
    expect(addsAfterRestart).toHaveLength(1);
    expect(soundManager.tunes.get(TUNE_KEY)?.play).toHaveBeenCalledTimes(1);
  });

  it('Start over then BEGIN keeps one tune', () => {
    // Scenario: Given BEGIN has started the tune once,
    // When Start over resets the stores and BEGIN is pressed again, Then the manager still holds one TUNE_KEY sound
    // and add was called once.
    const soundManager = makeSoundManager();
    const boot = bootScene(soundManager);
    boot.create();

    // Given BEGIN starts the tune
    useSessionStore.setState({ started: true });
    expect(soundManager.add).toHaveBeenCalledTimes(1);

    // When Start over resets the session and UI stores to their defaults, as startOver does
    useSessionStore.getState().reset();
    useUiStore.setState({ soundEnabled: true });
    expect(useSessionStore.getState().started).toBe(false);

    // And BEGIN is pressed again
    useSessionStore.setState({ started: true });

    // Then add was still called once and one TUNE_KEY sound exists
    expect(soundManager.add).toHaveBeenCalledTimes(1);
    expect(soundManager.getAll(TUNE_KEY)).toHaveLength(1);
  });
});

describe('bootScene arrival runs no object action', () => {
  const deskSpecOnce = {
    id: 'desk',
    position: { x: 50, y: 0 },
    interactionBounds: { x: 100, y: 0, width: 40, height: 20 },
    actions: [{ id: 'inspect' }],
  };
  const deskBoundsOnce = { x: 100, y: 0, width: 40, height: 20 };

  it('the arrival callback after completeWalk leaves performObjectAction at zero calls and plays no inspect sound', async () => {
    // Given the real startBoyWalk and the real performObjectAction with sound on, and a desk click whose walk is recorded,
    // When the walk completes through update and the BootScene arrival callback is fired afterwards,
    // Then performObjectAction is never called, no inspect sound is requested, and interact plays once.
    const actualBoyWalk = await vi.importActual<typeof import('../src/phaser/boyWalk')>('../src/phaser/boyWalk');
    const actualActions = await vi.importActual<typeof import('../src/runtime/objectActions')>('../src/runtime/objectActions');
    vi.mocked(performObjectAction).mockImplementation(actualActions.performObjectAction);
    vi.mocked(startBoyWalk).mockImplementationOnce(actualBoyWalk.startBoyWalk);
    vi.mocked(play).mockClear();
    vi.mocked(performObjectAction).mockClear();
    useUiStore.setState({ soundEnabled: true });
    useGameStore.setState({ state: makeState() });

    const boot = new BootScene();
    const desk = { spec: deskSpecOnce, isFocused: false } as unknown as SceneObject;
    const interactThenIdle = vi.fn();
    (boot as unknown as { characters: unknown }).characters = { sprites: [], play: vi.fn(), interactThenIdle };
    selectPendingWalk(boot, 'desk', deskBoundsOnce);

    boot.walkTo(desk);
    boot.update(0, 3000);
    const onArrive = vi.mocked(startBoyWalk).mock.calls[0][2];
    onArrive();

    expect(performObjectAction).not.toHaveBeenCalled();
    expect(vi.mocked(play).mock.calls.filter(([id]) => id === 'inspect')).toHaveLength(0);
    expect(interactThenIdle).toHaveBeenCalledTimes(1);

    vi.mocked(performObjectAction).mockImplementation(() => []);
  });
});

describe('bootScene arriveAt runs no action and adds no story line', () => {
  const deskSpecArrive = {
    id: 'desk',
    position: { x: 50, y: 0 },
    interactionBounds: { x: 100, y: 0, width: 40, height: 20 },
    actions: [{ id: 'inspect' }],
  };
  const deskBoundsArrive = { x: 100, y: 0, width: 40, height: 20 };

  it('arriveAt leaves performObjectAction at zero calls and the story log length unchanged', () => {
    // Given a BootScene with a pending desk walk and an empty story log,
    // When arriveAt runs for the desk, Then performObjectAction is never called and the story log length is unchanged.
    useGameStore.setState({ state: makeState() });
    useSessionStore.setState({ storyLog: [] });
    const logBefore = useSessionStore.getState().storyLog.length;

    const boot = new BootScene();
    const desk = { spec: deskSpecArrive, isFocused: false } as unknown as SceneObject;
    (boot as unknown as { characters: unknown }).characters = { sprites: [], play: vi.fn(), interactThenIdle: vi.fn() };
    selectPendingWalk(boot, 'desk', deskBoundsArrive);
    vi.mocked(performObjectAction).mockClear();

    (boot as unknown as { arriveAt: (target: SceneObject) => void }).arriveAt(desk);

    expect(performObjectAction).toHaveBeenCalledTimes(0);
    expect(useSessionStore.getState().storyLog.length).toBe(logBefore);
  });
});

describe('BootScene floor click walks the boy toward the clicked x', () => {
  beforeEach(() => {
    useGameStore.setState({ state: makeState() });
    vi.mocked(startBoyWalk).mockClear();
  });

  afterEach(() => {
    vi.mocked(startBoyWalk).mockReset();
    delete (window as unknown as { __boyState?: unknown }).__boyState;
  });

  it('a floor tap right of the boy walks him right: x rises every frame to the mapped x, walk-right, facing right, then idle', async () => {
    // Scenario: Given a created BootScene with the canvas rect (0, 107, 1120, 630), the boy at x 120 and the real startBoyWalk,
    // When a floor tap is made at screen x 900 through the input layer and update runs frame by frame,
    // Then the walk target is the mapped game x about 386, x increases on every frame until it reaches the target,
    // y walks toward the clamped band y, walk-right is played with facing right, and idle is played on arrival.
    const actual = await vi.importActual<typeof import('../src/phaser/boyWalk')>('../src/phaser/boyWalk');
    vi.mocked(startBoyWalk).mockImplementation(actual.startBoyWalk);
    const handlers = new Map<string, (pointer: unknown, over: unknown[]) => void>();
    const boot = new BootScene();
    Object.assign(boot, {
      game: {
        canvas: {
          getBoundingClientRect: () => ({ left: 0, top: 107, width: 1120, height: 630, right: 1120, bottom: 737, x: 0, y: 107 }),
        },
      },
    });
    Object.assign(boot.input, {
      on: vi.fn((event: string, fn: (pointer: unknown, over: unknown[]) => void) => {
        handlers.set(event, fn);
      }),
      off: vi.fn(),
    });
    boot.create();
    boot.boy.x = 120;
    const boySprite = (boot as unknown as { boySheetSprite(): { y: number } | undefined }).boySheetSprite();
    const yBefore = boySprite?.y;
    const boyPlay = boyPlaySpies.at(-1);
    expect(boyPlay).toBeDefined();
    boyPlay?.mockClear();

    const pointer = { worldX: 900, event: { clientX: 900, clientY: 600 } };
    handlers.get('pointerdown')?.(pointer, []);
    handlers.get('pointerup')?.(pointer, []);

    const target = vi.mocked(startBoyWalk).mock.calls[0]?.[1] as number;
    expect(target).toBeCloseTo(386, 0);
    expect(boot.facing).toBe('right');
    expect(boyPlay?.mock.calls.map((call) => call[0])).toContain('walk-right');

    const xs: number[] = [boot.boy.x];
    for (let i = 0; i < 300 && boot.boy.x !== target; i++) {
      boot.update(0, 100);
      xs.push(boot.boy.x);
    }
    expect(boot.boy.x).toBe(target);
    for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeGreaterThan(xs[i - 1]);
    expect(boySprite?.y).toBeGreaterThanOrEqual(FLOOR_TOP_Y);
    expect(boySprite?.y).toBeLessThanOrEqual(FLOOR_BOTTOM_Y);
    expect(boot.facing).toBe('right');
    expect(boyPlay?.mock.calls.at(-1)?.[0]).toBe('idle');
  });
});

describe('__boyDebug reports walk state', () => {
  beforeEach(() => {
    useGameStore.setState({ state: makeState() });
    vi.mocked(startBoyWalk).mockClear();
  });

  afterEach(() => {
    vi.mocked(startBoyWalk).mockReset();
    delete (window as unknown as { __boyDebug?: unknown }).__boyDebug;
  });

  it('__boyDebug reports walk state: after a floor walk to x 300 it reports the walkToX x, the walk-right clip, facing right and boy.x', async () => {
    // Given a created BootScene with the canvas rect (0, 107, 1120, 630), the boy at x 120 and the real startBoyWalk
    const actual = await vi.importActual<typeof import('../src/phaser/boyWalk')>('../src/phaser/boyWalk');
    vi.mocked(startBoyWalk).mockImplementation(actual.startBoyWalk);
    const handlers = new Map<string, (pointer: unknown, over: unknown[]) => void>();
    const boot = new BootScene();
    Object.assign(boot, {
      game: {
        canvas: {
          getBoundingClientRect: () => ({ left: 0, top: 107, width: 1120, height: 630, right: 1120, bottom: 737, x: 0, y: 107 }),
        },
      },
    });
    Object.assign(boot.input, {
      on: vi.fn((event: string, fn: (pointer: unknown, over: unknown[]) => void) => {
        handlers.set(event, fn);
      }),
      off: vi.fn(),
    });
    boot.create();
    boot.boy.x = 120;

    // The boy's sprite reports the clip it last played, as the Phaser animation manager does
    const boySprite = (boot as unknown as { boySheetSprite(): { anims: unknown } | undefined }).boySheetSprite();
    const boyPlay = boyPlaySpies.at(-1);
    boyPlay?.mockImplementation((key: string) => {
      if (boySprite) boySprite.anims = { currentAnim: { key } };
    });

    // When a floor tap is made at client x 700 (game x 300) through the input layer
    const pointer = { worldX: 700, event: { clientX: 700, clientY: 600 } };
    handlers.get('pointerdown')?.(pointer, []);
    handlers.get('pointerup')?.(pointer, []);

    // Then window.__boyDebug reports the walkToX x 300, the walk-right clip, facing right and the current boy.x
    const debug = (window as unknown as {
      __boyDebug?: () => { x: number; facing: string; clip: string | undefined; lastWalkToX?: number };
    }).__boyDebug;
    const state = debug?.();
    expect(state?.lastWalkToX).toBeCloseTo(300, 6);
    expect(state?.clip).toBe('walk-right');
    expect(state?.facing).toBe('right');
    expect(state?.x).toBe(boot.boy.x);
  });
});

describe('REQ-468 BootScene retarget and same-spot walk', () => {
  const FRAME_MS = 1000 / 60;

  beforeEach(() => {
    useGameStore.setState({ state: makeState() });
    vi.mocked(startBoyWalk).mockReset();
  });

  afterEach(() => {
    vi.mocked(startBoyWalk).mockReset();
    delete (window as unknown as { __boyState?: unknown }).__boyState;
  });

  // Creates a BootScene that runs the real startBoyWalk, with a character-layer double that records clip plays.
  async function createWalkingBoot(startX: number) {
    const actual = await vi.importActual<typeof import('../src/phaser/boyWalk')>('../src/phaser/boyWalk');
    vi.mocked(startBoyWalk).mockImplementation(actual.startBoyWalk);
    const boot = new BootScene();
    boot.create();
    const play = vi.fn();
    (boot as unknown as { characters: unknown }).characters = { sprites: [], play, interactThenIdle: vi.fn() };
    boot.boy.x = startX;
    boot.boy.facing = 'right';
    return { boot, play };
  }

  it('retarget mid-walk has no jump: the next step after a retarget moves at most WALK_SPEED_PX_PER_S * dt and the walk ends at the new target', async () => {
    // Given a BootScene walking the boy right toward x 400 from x 100 and five 1/60 s frames have run,
    // When walkTo retargets to x 50 (left of the boy) and one frame runs,
    // Then that step moves the boy at most WALK_SPEED_PX_PER_S * dt px, and repeated frames end exactly at x 50.
    const { boot, play } = await createWalkingBoot(100);
    boot.walkTo(400);
    for (let i = 0; i < 5; i++) boot.update(0, FRAME_MS);
    const before = boot.boy.x;

    boot.walkTo(50);
    expect(boot.boy.x).toBe(before);
    boot.update(0, FRAME_MS);
    expect(Math.abs(boot.boy.x - before)).toBeLessThanOrEqual(WALK_SPEED_PX_PER_S * (1 / 60) + 1e-9);
    expect(play).toHaveBeenLastCalledWith('boy', 'walk-left');
    expect(boot.facing).toBe('left');

    for (let i = 0; i < 1000 && boot.boy.x !== 50; i++) boot.update(0, FRAME_MS);
    expect(boot.boy.x).toBe(50);
  });

  it('same-spot click starts no walk: a click within ARRIVAL_PX of boy.x changes neither animation nor boy.x', async () => {
    // Given a BootScene with the boy idle at x 200 facing left,
    // When walkTo is called with x 200 + ARRIVAL_PX (within the arrival tolerance),
    // Then no clip is played, boy.x stays 200 and facing stays left.
    const { boot, play } = await createWalkingBoot(200);
    boot.facing = 'left';
    play.mockClear();

    boot.walkTo(200 + ARRIVAL_PX);
    expect(play).not.toHaveBeenCalled();
    expect(boot.boy.x).toBe(200);
    expect(boot.facing).toBe('left');
  });
});

describe('BootScene restore and echo guard leave no stale floor target (UNIT-975)', () => {
  const FRAME_MS = 1000 / 60;

  beforeEach(() => {
    useGameStore.setState({ state: makeState() });
    vi.mocked(startBoyWalk).mockReset();
    useSessionStore.getState().reset();
  });

  afterEach(() => {
    vi.mocked(startBoyWalk).mockReset();
    delete (window as unknown as { __boyState?: unknown }).__boyState;
  });

  it('Given a saved boy at x 100, when a floor walk to x 400 starts, then the walk target stays 400, the echo returns at once, and a later walk starts', async () => {
    // Given the saved boy at x 100 restored on create, and the real startBoyWalk
    const actual = await vi.importActual<typeof import('../src/phaser/boyWalk')>('../src/phaser/boyWalk');
    vi.mocked(startBoyWalk).mockImplementation(actual.startBoyWalk);
    useSessionStore.setState({ boy: { x: 100, facing: 'left' } });
    const boot = new BootScene();
    boot.create();
    expect(boot.boy.x).toBe(100);

    // And a character layer whose walkTo echoes back into BootScene.walkTo, counting each echo
    const play = vi.fn();
    const echoWalkTo = vi.fn((toX: number) => {
      boot.walkTo(toX);
    });
    (boot as unknown as { characters: unknown }).characters = { sprites: [], play, interactThenIdle: vi.fn(), walkTo: echoWalkTo };

    // When a floor walk to x 400 starts
    boot.walkTo(400);

    // Then the echo ran once inside the start and returned at once, and the boy starts walking from 100 toward 400
    expect(echoWalkTo).toHaveBeenCalledTimes(1);
    expect(echoWalkTo).toHaveBeenCalledWith(400, expect.any(Function));
    boot.update(0, FRAME_MS);
    expect(boot.boy.x).toBeGreaterThan(100);
    expect(boot.boy.x).toBeLessThan(400);

    // And the walk target stays 400: the boy ends exactly on 400 and never overshoots
    for (let i = 0; i < 1000 && boot.boy.x !== 400; i++) boot.update(0, FRAME_MS);
    expect(boot.boy.x).toBe(400);

    // When a later walk to x 50 starts after the arrival
    boot.walkTo(50);

    // Then that walk starts: the echo runs again and the boy walks left toward 50
    expect(echoWalkTo).toHaveBeenCalledTimes(2);
    boot.update(0, FRAME_MS);
    expect(boot.boy.x).toBeLessThan(400);
    for (let i = 0; i < 1000 && boot.boy.x !== 50; i++) boot.update(0, FRAME_MS);
    expect(boot.boy.x).toBe(50);
  });
});

describe('floor walkTo from BootScene keeps the mapped x (UNIT-979)', () => {
  const FRAME_MS = 1000 / 60;

  beforeEach(() => {
    useGameStore.setState({ state: makeState() });
    vi.mocked(startBoyWalk).mockReset();
    useSessionStore.getState().reset();
  });

  afterEach(() => {
    vi.mocked(startBoyWalk).mockReset();
    delete (window as unknown as { __boyState?: unknown }).__boyState;
    delete (window as unknown as { __boyDebug?: unknown }).__boyDebug;
  });

  it('floor walkTo from BootScene keeps the mapped x and the echo does not start a second walk', async () => {
    // Given a BootScene with the boy at x 230 running the real startBoyWalk,
    const actual = await vi.importActual<typeof import('../src/phaser/boyWalk')>('../src/phaser/boyWalk');
    vi.mocked(startBoyWalk).mockImplementation(actual.startBoyWalk);
    useSessionStore.setState({ boy: { x: 230, facing: 'right' } });
    const boot = new BootScene();
    boot.create();
    expect(boot.boy.x).toBe(230);

    // and a character layer whose walkTo echoes back into BootScene.walkTo, counting each echo
    const play = vi.fn();
    const echoWalkTo = vi.fn((toX: number) => {
      boot.walkTo(toX);
    });
    (boot as unknown as { characters: unknown }).characters = { sprites: [], play, interactThenIdle: vi.fn(), walkTo: echoWalkTo };

    // When a floor walk to x 385 is started once from BootScene
    boot.walkTo(385);

    // Then the echo ran once and returned at once: exactly one walk-right clip request starts the walk
    expect(echoWalkTo).toHaveBeenCalledTimes(1);
    expect(echoWalkTo).toHaveBeenCalledWith(385, expect.any(Function));
    expect(play.mock.calls.filter((call: unknown[]) => call[1] === 'walk-right')).toHaveLength(1);

    // And the boy moves right toward 385 and ends exactly on it, never on the echo's target
    let previous = boot.boy.x;
    for (let i = 0; i < 1000 && boot.boy.x !== 385; i++) {
      boot.update(0, FRAME_MS);
      expect(boot.boy.x).toBeGreaterThanOrEqual(previous);
      previous = boot.boy.x;
    }
    expect(boot.boy.x).toBe(385);
    expect(echoWalkTo).toHaveBeenCalledTimes(1);

    // And the debug state reports the walk target 385 as lastWalkToX
    const debug = (window as unknown as {
      __boyDebug?: () => { x: number; lastWalkToX?: number };
    }).__boyDebug;
    expect(debug?.().lastWalkToX).toBe(385);
  });
});

describe('REQ-480 sequential floor clicks', () => {
  beforeEach(() => {
    useGameStore.setState({ state: makeState() });
    vi.mocked(startBoyWalk).mockClear();
  });

  afterEach(() => {
    vi.mocked(startBoyWalk).mockReset();
    delete (window as unknown as { __boyState?: unknown }).__boyState;
  });

  it('sequential floor clicks all start a walk', async () => {
    // Given a created BootScene with the canvas rect (0, 107, 1120, 630) and the real startBoyWalk,
    // When floor clicks at screen x 900, 600 and 200 are made in turn, each after the boy arrived at the previous target,
    // Then each click starts a walk to its mapped game x (about 386, 257 and 86), and the boy moves to each one, never staying at x 0.
    const actual = await vi.importActual<typeof import('../src/phaser/boyWalk')>('../src/phaser/boyWalk');
    vi.mocked(startBoyWalk).mockImplementation(actual.startBoyWalk);
    const handlers = new Map<string, (pointer: unknown, over: unknown[]) => void>();
    const boot = new BootScene();
    Object.assign(boot, {
      game: {
        canvas: {
          getBoundingClientRect: () => ({ left: 0, top: 107, width: 1120, height: 630, right: 1120, bottom: 737, x: 0, y: 107 }),
        },
      },
    });
    Object.assign(boot.input, {
      on: vi.fn((event: string, fn: (pointer: unknown, over: unknown[]) => void) => {
        handlers.set(event, fn);
      }),
      off: vi.fn(),
    });
    boot.create();
    boot.boy.x = 120;

    const clicks: Array<{ clientX: number; expected: number }> = [
      { clientX: 900, expected: 385.71 },
      { clientX: 600, expected: 257.14 },
      { clientX: 200, expected: 85.71 },
    ];
    for (const { clientX, expected } of clicks) {
      const callsBefore = vi.mocked(startBoyWalk).mock.calls.length;
      const pointer = { worldX: clientX, event: { clientX, clientY: 600 } };
      handlers.get('pointerdown')?.(pointer, []);
      handlers.get('pointerup')?.(pointer, []);

      // The first startBoyWalk call after the click is the floor walk; the character layer's echo follows it.
      expect(vi.mocked(startBoyWalk).mock.calls.length).toBeGreaterThan(callsBefore);
      const target = vi.mocked(startBoyWalk).mock.calls[callsBefore]?.[1] as number;
      expect(target).toBeCloseTo(expected, 1);

      const startX = boot.boy.x;
      expect(startX).not.toBe(0);
      for (let i = 0; i < 300 && boot.boy.x !== target; i++) boot.update(0, 100);
      expect(boot.boy.x).toBe(target);
      expect(boot.boy.x).not.toBe(startX);
    }
  });

  it('floor click clears pending object walk: a floor click at screen x 900 clears the pending record and walks the boy right toward about 385 without reaching 0', async () => {
    // Given a created BootScene with the real startBoyWalk, the canvas rect (0, 107, 1120, 630),
    // and a pending object walk set through setPendingWalkX with the boy at x 120
    const actual = await vi.importActual<typeof import('../src/phaser/boyWalk')>('../src/phaser/boyWalk');
    vi.mocked(startBoyWalk).mockImplementation(actual.startBoyWalk);
    const handlers = new Map<string, (pointer: unknown, over: unknown[]) => void>();
    const boot = new BootScene();
    Object.assign(boot, {
      game: {
        canvas: {
          getBoundingClientRect: () => ({ left: 0, top: 107, width: 1120, height: 630, right: 1120, bottom: 737, x: 0, y: 107 }),
        },
      },
    });
    Object.assign(boot.input, {
      on: vi.fn((event: string, fn: (pointer: unknown, over: unknown[]) => void) => {
        handlers.set(event, fn);
      }),
      off: vi.fn(),
    });
    boot.create();
    boot.boy.x = 120;
    selectPendingWalk(boot, 'desk', { x: 0, y: 0, width: 10, height: 10 });
    setPendingWalkX(boot, 200);
    expect(getPendingWalk(boot)).toBeDefined();

    // When the mouse taps the floor at client x 900 (game x about 385.71)
    const pointer = { worldX: 900, event: { clientX: 900, clientY: 600 } };
    handlers.get('pointerdown')?.(pointer, []);
    handlers.get('pointerup')?.(pointer, []);

    // Then the pending object is cleared, the pending x is the clamped floor target, and the boy moves right on every step toward about 385 and never reaches 0
    const target = (900 / 1120) * 480;
    expect(getPendingWalk(boot)).toBeUndefined();
    let previous = boot.boy.x;
    for (let i = 0; i < 300 && Math.abs(boot.boy.x - target) > 0.01; i++) {
      boot.update(0, 100);
      expect(boot.boy.x).toBeGreaterThan(previous);
      expect(boot.boy.x).not.toBe(0);
      previous = boot.boy.x;
    }
    expect(boot.boy.x).toBeCloseTo(target, 1);
  });
});

describe('BootScene sequential floor clicks (UNIT-999)', () => {
  beforeEach(() => {
    useGameStore.setState({ state: makeState() });
    vi.mocked(startBoyWalk).mockClear();
  });

  afterEach(() => {
    vi.mocked(startBoyWalk).mockReset();
    delete (window as unknown as { __boyState?: unknown }).__boyState;
  });

  it('sequential floor clicks each walk toward the mapped x', async () => {
    // Given a created BootScene with the real startBoyWalk and the canvas rect (0, 107, 1120, 630),
    // When floor clicks at 900,600 then 600,600 then 200,680 are made in turn, each after the previous walk ended,
    // Then each walk moves the boy toward its mapped x, ends exactly at clampFloorX of that x,
    // and ends idle with no interact clip played.
    const actual = await vi.importActual<typeof import('../src/phaser/boyWalk')>('../src/phaser/boyWalk');
    vi.mocked(startBoyWalk).mockImplementation(actual.startBoyWalk);
    const rect = { left: 0, top: 107, width: 1120, height: 630, right: 1120, bottom: 737, x: 0, y: 107 };
    const handlers = new Map<string, (pointer: unknown, over: unknown[]) => void>();
    const boot = new BootScene();
    Object.assign(boot, {
      game: { canvas: { getBoundingClientRect: () => rect } },
    });
    Object.assign(boot.input, {
      on: vi.fn((event: string, fn: (pointer: unknown, over: unknown[]) => void) => {
        handlers.set(event, fn);
      }),
      off: vi.fn(),
    });
    boot.create();
    boot.boy.x = 120;
    // The character layer is a double without walkTo: arrival comes from update, and the clip calls are observed here.
    const play = vi.fn();
    const interactThenIdle = vi.fn();
    (boot as unknown as { characters: unknown }).characters = { sprites: [], play, interactThenIdle };

    const clicks: Array<{ clientX: number; clientY: number }> = [
      { clientX: 900, clientY: 600 },
      { clientX: 600, clientY: 600 },
      { clientX: 200, clientY: 680 },
    ];
    for (const { clientX, clientY } of clicks) {
      const expected = clampFloorX(screenToGame(clientX, clientY, rect, GAME_WIDTH, GAME_HEIGHT)!.x);
      const startX = boot.boy.x;
      const pointer = { worldX: clientX, event: { clientX, clientY } };
      handlers.get('pointerdown')?.(pointer, []);
      handlers.get('pointerup')?.(pointer, []);

      // One frame of 0.1 s moves the boy at most WALK_SPEED_PX_PER_S * 0.1 px toward the target.
      advanceBoyWalk(boot, 0.1);
      if (startX !== expected) {
        expect(Math.sign(boot.boy.x - startX)).toBe(Math.sign(expected - startX));
      }

      for (let i = 0; i < 1000 && boot.boy.x !== expected; i++) advanceBoyWalk(boot, 0.1);
      expect(boot.boy.x).toBe(expected);
      expect(boot.boy.facing).toBe(expected > startX ? 'right' : 'left');
      expect(play).toHaveBeenLastCalledWith('boy', 'idle');
      expect(play).not.toHaveBeenCalledWith('boy', 'interact');
      expect(interactThenIdle).not.toHaveBeenCalled();
    }
  });
});

describe('bootScene existing tests', () => {
  beforeEach(() => {
    useGameStore.setState({ state: makeState() });
  });

  it('create() adds a character:boy-sheet sprite so the boy is drawn', () => {
    const boot = new BootScene();
    boot.create();
    const addSprite = (boot as unknown as { add: { sprite: ReturnType<typeof vi.fn> } }).add.sprite;
    expect(addSprite.mock.calls.some((call: unknown[]) => call[2] === 'character:boy-sheet')).toBe(true);
  });

  it('boySheetSprite() returns the boy sprite after create()', () => {
    const boot = new BootScene();
    boot.create();
    const sprite = (boot as unknown as { boySheetSprite(): { anims: unknown } | undefined }).boySheetSprite();
    expect(sprite).toBeDefined();
  });
});
