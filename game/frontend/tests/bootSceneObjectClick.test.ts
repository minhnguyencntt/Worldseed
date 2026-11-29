import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BootScene } from '../src/phaser/BootScene';
import { useGameStore } from '../src/store/gameStore';
import { buildScene } from '@game/engine/buildScene';
import { performObjectAction } from '../src/runtime/objectActions';
import * as boyWalk from '../src/phaser/boyWalk';
import { phaserToReact } from '../src/phaser/events';

// The walk's arrival callback is captured here, the way the Phaser tween hands it over; the test decides when it fires.
const walkTo = vi.hoisted(() => vi.fn());

// startBoyWalk is spied on and keeps its real behaviour, so the walk still reaches the characters' walkTo.
vi.mock('../src/phaser/boyWalk', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/phaser/boyWalk')>();
  return { ...original, startBoyWalk: vi.fn(original.startBoyWalk) };
});

// Characters is replaced by a fake: walkTo stores its onArrive argument, the other methods are no-op spies.
vi.mock('../src/phaser/characters', () => ({
  createCharacters: vi.fn(() => ({
    sprites: [],
    play: vi.fn(),
    interactThenIdle: vi.fn(),
    walkTo,
    dispose: vi.fn(),
  })),
}));

// The action runner is replaced by a spy so the test counts its calls.
vi.mock('../src/runtime/objectActions', () => ({
  performObjectAction: vi.fn(() => []),
}));

// Phaser is a browser canvas runtime: create() and shutdown only need Scene.events, tweens, input, anims, textures and cameras.
vi.mock('phaser', () => ({
  default: {
    Scene: class {
      events = { once: vi.fn() };
      tweens = { killAll: vi.fn() };
      anims = { remove: vi.fn() };
      textures = { remove: vi.fn() };
      cameras = { main: { off: vi.fn(), scrollX: 0, scrollY: 0, zoom: 1 } };
      input = { keyboard: { on: vi.fn(), off: vi.fn() } };
    },
    Scenes: { Events: { SHUTDOWN: 'shutdown' } },
    Cameras: { Scene2D: { Events: { FADE_OUT_COMPLETE: 'camerafadeoutcomplete' } } },
    Animations: { Events: { ANIMATION_COMPLETE: 'animationcomplete' } },
  },
}));

// Content is replaced so the test does not parse YAML: one object 'bed' at x 120 whose first action is 'inspect'.
vi.mock('../src/runtime/content', () => ({
  scene: {
    id: 'bedroom',
    title: 'Bedroom',
    objects: [
      {
        id: 'bed',
        name: 'Bed',
        description: 'A narrow bed.',
        position: { x: 120, y: 140 },
        actions: [{ id: 'inspect', label: 'Inspect' }],
      },
    ],
    dialogue: [],
    openingDialogue: [],
    characters: [{ id: 'boy', position: { x: 0 } }],
  },
  sceneSpec: { id: 'bedroom', objects: [] },
  manifest: { version: 1, assets: [] },
  world: { id: 'the-boys-room', startScene: 'bedroom' },
}));

// Only buildScene is replaced, so the scene holds one fake 'bed' object; moveFocus stays real.
vi.mock('@game/engine/buildScene', async (orig) => ({
  ...(await orig<typeof import('@game/engine/buildScene')>()),
  buildScene: vi.fn(),
}));
vi.mock('@game/engine/buildEffects', () => ({ buildEffects: vi.fn(() => []), destroyEffects: vi.fn() }));
vi.mock('@game/engine/playSceneTransition', () => ({ playSceneTransition: vi.fn() }));
vi.mock('../src/phaser/renderContext', () => ({ createPhaserRenderContext: vi.fn(() => ({})) }));
vi.mock('../src/phaser/effectContext', () => ({ createPhaserEffectContext: vi.fn(() => ({})) }));

const TARGET_X = 120; // The clicked object's walk target x.
const START_X = 0;
const FRAME_MS = 1000 / 60; // One frame at 60 fps.

type FakeScene = { events: { once: ReturnType<typeof vi.fn> } };

// Fake scene object: onInteract keeps the handler so the test can click 'bed' the way the player does.
const makeFakeBed = () => {
  const focusState = { isFocused: false };
  const interact: { handler: (() => void) | null } = { handler: null };
  return {
    spec: { id: 'bed', position: { x: TARGET_X, y: 140 } },
    isVisible: true,
    get isFocused(): boolean {
      return focusState.isFocused;
    },
    getBounds: () => ({ x: 100, y: 100, width: 40, height: 40 }),
    sync: vi.fn(),
    destroy: vi.fn(),
    onInteract: vi.fn((fn: () => void) => {
      interact.handler = fn;
    }),
    onHoverChange: vi.fn(),
    handleKey: vi.fn(),
    focus: vi.fn(() => {
      focusState.isFocused = true;
    }),
    blur: vi.fn(() => {
      focusState.isFocused = false;
    }),
    click: () => interact.handler?.(),
  };
};

describe('bootSceneObjectClick', () => {
  let boot: BootScene;
  let bed: ReturnType<typeof makeFakeBed>;

  const scene = () => boot as unknown as FakeScene;

  const shutdownHandler = () =>
    scene().events.once.mock.calls.find(([event]) => event === 'shutdown')?.[1] as (() => void) | undefined;

  // The arrival callback passed to the most recent walkTo call.
  const storedOnArrive = (): (() => void) => {
    const call = walkTo.mock.calls.at(-1);
    expect(call, 'walkTo call').toBeDefined();
    return call![1] as () => void;
  };

  // Advances the scene by one frame through its real update loop.
  const frame = (): void => boot.update(0, FRAME_MS);

  beforeEach(() => {
    vi.clearAllMocks();
    bed = makeFakeBed();
    vi.mocked(buildScene).mockReturnValue([bed] as unknown as ReturnType<typeof buildScene>);
    useGameStore.setState({ state: null, focusedObjectId: null });

    boot = new BootScene();
    boot.create();
    boot.boy.x = START_X;
  });

  afterEach(() => {
    shutdownHandler()?.();
    useGameStore.setState({ state: null, focusedObjectId: null });
  });

  it('test objectClick does not run the action synchronously', () => {
    // Scenario: Given the boy at x 0, When the object 'bed' (walk target x 120) is clicked,
    // Then the walk to 120 starts and performObjectAction has 0 calls before any frame is advanced.
    bed.click();

    // startBoyWalk receives the same arguments input.ts passes: the scene, the clicked object and an arrival callback.
    expect(boyWalk.startBoyWalk, 'startBoyWalk call').toHaveBeenCalledWith(boot, bed, expect.any(Function));
    expect(performObjectAction).toHaveBeenCalledTimes(0);
  });

  it('test objectClick runs no action when the boy reaches the target x', () => {
    // Scenario: Given the click on 'bed' started the walk, When the mocked walk reaches x 120 and its arrival fires,
    // Then performObjectAction has 0 calls at arrival and still 0 calls after advancing a further frame;
    // the object action runs only from the ObjectOverlay button.
    bed.click();
    expect(performObjectAction, 'calls right after click').toHaveBeenCalledTimes(0);

    // The mocked walk has reached the target x; its stored arrival callback fires the way the tween hands it over.
    boot.boy.x = TARGET_X;
    storedOnArrive()();

    expect(performObjectAction, 'calls at arrival').toHaveBeenCalledTimes(0);

    // A further frame must not run the action either.
    frame();
    expect(performObjectAction, 'calls after advancing further').toHaveBeenCalledTimes(0);
  });

  it('emits objectClick once after arrival, none during the walk', () => {
    // Given the boy at x 0 and a click on 'bed' that starts its walk, with the phaserToReact bus spied,
    // When a partial walk of 10 frames runs, Then objectClick has 0 calls and the boy is still short of x 120,
    // When the walk runs on until the boy arrives, Then objectClick is emitted exactly once with the id 'bed'.
    const emit = vi.spyOn(phaserToReact, 'emit');
    const objectClicks = () => emit.mock.calls.filter(([event]) => event === 'objectClick');

    bed.click();
    for (let i = 0; i < 10; i++) frame();
    expect(boot.boy.x, 'boy x mid-walk').toBeGreaterThan(START_X);
    expect(boot.boy.x, 'boy x mid-walk').toBeLessThan(TARGET_X);
    expect(objectClicks(), 'objectClick calls mid-walk').toHaveLength(0);

    for (let i = 0; i < 1000; i++) frame();
    expect(objectClicks(), 'objectClick calls after arrival').toHaveLength(1);
    expect(objectClicks()[0][1], 'objectClick payload').toMatchObject({ id: 'bed' });
    emit.mockRestore();
  });
});
