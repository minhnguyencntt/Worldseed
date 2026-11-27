import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BootScene } from '../src/phaser/BootScene';
import { useGameStore } from '../src/store/gameStore';
import { buildScene } from '@game/engine/buildScene';
import { performObjectAction } from '../src/runtime/objectActions';
import { WALK_SPEED } from '../src/phaser/boyWalk';

// The walk's arrival callback is captured here, the way the Phaser tween hands it over; the test decides when it fires.
const walkTo = vi.hoisted(() => vi.fn());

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
// At WALK_SPEED 60 px/s one 60 fps frame moves the boy 1 px, so reaching x 120 takes 120 frames.
const FRAMES_TO_TARGET = TARGET_X / (WALK_SPEED * (FRAME_MS / 1000));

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

    expect(walkTo, 'walkTo call').toHaveBeenCalledWith(TARGET_X, expect.any(Function));
    expect(performObjectAction).toHaveBeenCalledTimes(0);
  });

  it('test objectClick runs the action once when the boy reaches the target x', () => {
    // Scenario: Given the click on 'bed' started the walk, When frames advance until boy x is 120,
    // Then performObjectAction has 0 calls while x is below 120, exactly 1 call with 'bed' at x 120,
    // and still exactly 1 call after advancing further.
    bed.click();
    expect(performObjectAction).toHaveBeenCalledTimes(0);

    for (let i = 0; i < FRAMES_TO_TARGET + 5 && boot.boy.x < TARGET_X; i++) {
      frame();
      if (boot.boy.x < TARGET_X) {
        expect(performObjectAction, `calls while boy x is ${boot.boy.x}`).toHaveBeenCalledTimes(0);
      }
    }
    expect(boot.boy.x, 'boy x after walking').toBe(TARGET_X);

    expect(performObjectAction, 'calls at arrival').toHaveBeenCalledTimes(1);
    expect(performObjectAction).toHaveBeenCalledWith('bed', 'inspect');

    // The walk's own tween callback may still fire after the frame loop; it must not run the action again.
    storedOnArrive()();
    frame();
    expect(performObjectAction, 'calls after advancing further').toHaveBeenCalledTimes(1);
  });
});
