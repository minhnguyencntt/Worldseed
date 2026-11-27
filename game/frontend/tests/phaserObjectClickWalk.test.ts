import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BootScene } from '../src/phaser/BootScene';
import { useGameStore } from '../src/store/gameStore';
import { buildScene } from '@game/engine/buildScene';
import { performObjectAction } from '../src/runtime/objectActions';

// The walk's arrival callback is captured here so the test can fire arrival deliberately.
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

// performObjectAction is the external action runner (game state and Phaser events): it is replaced by a spy.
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

type FakeScene = { events: { once: ReturnType<typeof vi.fn> } };

// Fake scene object: onInteract keeps the handler so the test can click 'bed' the way the player does.
const makeFakeBed = () => {
  const focusState = { isFocused: false };
  const interact: { handler: (() => void) | null } = { handler: null };
  return {
    spec: { id: 'bed', position: { x: 120, y: 140 } },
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

describe('objectClick walks the boy, then runs the action on arrival', () => {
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

  beforeEach(() => {
    vi.clearAllMocks();
    bed = makeFakeBed();
    vi.mocked(buildScene).mockReturnValue([bed] as unknown as ReturnType<typeof buildScene>);
    useGameStore.setState({ state: null, focusedObjectId: null });

    boot = new BootScene();
    boot.create();
  });

  afterEach(() => {
    shutdownHandler()?.();
    useGameStore.setState({ state: null, focusedObjectId: null });
  });

  it('walks to walkTargetX without running the action before arrival', () => {
    // Given the 'bed' object whose walkTargetX is 120
    // When objectClick fires for 'bed'
    bed.click();
    // Then walkTo is called with 120 and performObjectAction has zero calls
    expect(walkTo, 'walkTo call').toHaveBeenCalledWith(120, expect.any(Function));
    expect(performObjectAction).not.toHaveBeenCalled();
  });

  it('runs the action once on arrival', () => {
    // Given objectClick fired for 'bed' and the walk is waiting for arrival
    bed.click();
    expect(performObjectAction).not.toHaveBeenCalled();
    // When the stored onArrive callback runs
    storedOnArrive()();
    // Then performObjectAction is called exactly once with 'bed' and the action id the old dispatch used
    expect(performObjectAction).toHaveBeenCalledTimes(1);
    expect(performObjectAction).toHaveBeenCalledWith('bed', 'inspect');
  });
});
