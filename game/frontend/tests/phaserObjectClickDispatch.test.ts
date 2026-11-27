import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BootScene } from '../src/phaser/BootScene';
import { useGameStore } from '../src/store/gameStore';
import { buildScene } from '@game/engine/buildScene';
import { walkTargetX } from '@game/engine/walkTarget';
import { performObjectAction } from '../src/runtime/objectActions';
import { startBoyWalk } from '../src/phaser/boyWalk';

// The action runner is replaced by a spy: the test counts how many times objectClick runs it.
vi.mock('../src/runtime/objectActions', () => ({
  performObjectAction: vi.fn(() => []),
}));

// startBoyWalk keeps its real behaviour; the spy only records the calls made by the objectClick handler.
vi.mock('../src/phaser/boyWalk', async (orig) => {
  const actual = await orig<typeof import('../src/phaser/boyWalk')>();
  return { ...actual, startBoyWalk: vi.fn(actual.startBoyWalk) };
});

// The walk's arrival callback is captured here, the way the Phaser tween hands it over.
const walkTo = vi.hoisted(() => vi.fn());

// Characters is replaced by a fake: walkTo stores its arguments, the other methods are no-op spies.
vi.mock('../src/phaser/characters', () => ({
  createCharacters: vi.fn(() => ({
    sprites: [],
    play: vi.fn(),
    interactThenIdle: vi.fn(),
    walkTo,
    dispose: vi.fn(),
  })),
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

const START_X = 0;

type FakeScene = { events: { once: ReturnType<typeof vi.fn> } };

// Fake scene object: onInteract keeps the handler so the test can click 'bed' the way the player does.
const makeFakeBed = () => {
  const focusState = { isFocused: false };
  const interact: { handler: (() => void) | null } = { handler: null };
  return {
    spec: { id: 'bed', position: { x: 120, y: 140 }, actions: [{ id: 'inspect', label: 'Inspect' }] },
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

describe('objectClick does not dispatch synchronously', () => {
  let boot: BootScene;
  let bed: ReturnType<typeof makeFakeBed>;

  const scene = () => boot as unknown as FakeScene;

  const shutdownHandler = () =>
    scene().events.once.mock.calls.find(([event]) => event === 'shutdown')?.[1] as (() => void) | undefined;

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

  it('objectClick makes zero performObjectAction calls at click time', () => {
    // Scenario: Given the boy at x 0, When the object 'bed' is clicked,
    // Then performObjectAction has zero calls and no object action runs synchronously.
    bed.click();

    expect(performObjectAction).toHaveBeenCalledTimes(0);
  });

  it('objectClick starts the walk to the object walkTargetX through startBoyWalk', () => {
    // Scenario: Given the boy at x 0, When the object 'bed' is clicked,
    // Then startBoyWalk is called once with the bed object and the walk is set to its walkTargetX.
    const walkTargetXOfBed = walkTargetX(bed.spec);
    expect(walkTargetXOfBed).toBe(120);

    bed.click();

    expect(startBoyWalk).toHaveBeenCalledTimes(1);
    expect(startBoyWalk).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ spec: expect.objectContaining({ id: 'bed' }) }),
      expect.any(Function),
    );
    expect(walkTo).toHaveBeenCalledWith(walkTargetXOfBed, expect.any(Function));
    expect(performObjectAction).toHaveBeenCalledTimes(0);
  });
});
