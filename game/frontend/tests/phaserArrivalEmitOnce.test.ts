import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { BootScene } from '../src/phaser/BootScene';
import { phaserToReact } from '../src/phaser/events';
import { useGameStore } from '../src/store/gameStore';
import { createInitialState } from '@game/state/gameState';
import { buildScene } from '@game/engine/buildScene';
import { scene as sceneSpecFixture, world as worldFixture } from '../src/runtime/content';

// Phaser is a browser canvas runtime; create() and update() only need the Scene members used below.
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
  },
}));

// Content is mocked so the test does not parse YAML or depend on authored scene data.
vi.mock('../src/runtime/content', () => ({
  scene: { id: 'bedroom', title: 'Bedroom', objects: [], dialogue: [], openingDialogue: [] },
  sceneSpec: { id: 'bedroom', objects: [] },
  manifest: { version: 1, assets: [] },
  world: { id: 'the-boys-room', startScene: 'bedroom' },
}));

vi.mock('@game/engine/buildScene', () => ({ buildScene: vi.fn(), moveFocus: vi.fn() }));
vi.mock('@game/engine/buildEffects', () => ({ buildEffects: vi.fn(() => []), destroyEffects: vi.fn() }));
vi.mock('@game/engine/playSceneTransition', () => ({ playSceneTransition: vi.fn() }));
vi.mock('../src/phaser/renderContext', () => ({ createPhaserRenderContext: vi.fn(() => ({})) }));
vi.mock('../src/phaser/effectContext', () => ({ createPhaserEffectContext: vi.fn(() => ({})) }));

type FakeScene = { events: { once: Mock } };

// The walks' arrival callbacks, in the order the boy was sent to walk. Each click starts a walk whose tween would call back on arrival.
let arrivals: Array<() => void> = [];

// Fires the arrival callback of one walk, as the boy's walk tween does when it completes.
const arriveWalk = (index: number) => arrivals[index]!();

// Fake scene object: records its interact handler so the test can click it like a pointer would.
const makeFakeObject = (id: string, x: number) => {
  let onInteract: (() => void) | null = null;
  return {
    sync: vi.fn(),
    destroy: vi.fn(),
    onInteract: vi.fn((fn: () => void) => {
      onInteract = fn;
    }),
    onHoverChange: vi.fn(),
    handleKey: vi.fn(),
    focus: vi.fn(),
    blur: vi.fn(),
    isFocused: false,
    spec: { id, position: { x } },
    getBounds: () => ({ x: x - 10, y: 20, width: 40, height: 60 }),
    click: () => onInteract?.(),
  };
};

describe('BootScene objectClick on arrival', () => {
  let boot: BootScene;
  let door: ReturnType<typeof makeFakeObject>;
  let lamp: ReturnType<typeof makeFakeObject>;
  let emit: Mock;

  const scene = () => boot as unknown as FakeScene;
  const objectClicks = () => emit.mock.calls.filter(([event]) => event === 'objectClick');

  beforeEach(() => {
    vi.clearAllMocks();
    arrivals = [];
    door = makeFakeObject('boy-door', 120);
    lamp = makeFakeObject('lamp', 300);
    vi.mocked(buildScene).mockReturnValue([door, lamp] as unknown as ReturnType<typeof buildScene>);
    useGameStore.setState({ state: createInitialState(worldFixture, sceneSpecFixture), focusedObjectId: null });
    boot = new BootScene();
    boot.create();
    // The boy's character layer is a double whose walkTo keeps each arrival callback, so the test decides when each walk arrives.
    (boot as unknown as { characters: unknown }).characters = {
      sprites: [],
      play: vi.fn(),
      walkTo: vi.fn((_toX: number, onArrive: () => void) => {
        arrivals.push(onArrive);
      }),
      interactThenIdle: vi.fn(),
      dispose: vi.fn(),
    };
    // Spy after create() so only emits from the click and the arrival are counted.
    emit = vi.spyOn(phaserToReact, 'emit') as unknown as Mock;
  });

  afterEach(() => {
    emit.mockRestore();
    const shutdown = scene().events.once.mock.calls.find(([event]) => event === 'shutdown');
    shutdown?.[1]?.();
    useGameStore.setState({ state: null, focusedObjectId: null });
  });

  it('emits objectClick once with the clicked id when the boy arrives', () => {
    // Given the boy is idle, when the player clicks boy-door at x 120 and the walk arrives
    door.click();
    arriveWalk(0);

    // Then objectClick is emitted exactly once, with the clicked id
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith('objectClick', expect.objectContaining({ id: 'boy-door' }));
  });

  it('never emits objectClick for a target that was replaced before arrival', () => {
    // Given the boy is walking to boy-door, when the player clicks lamp instead
    door.click();
    lamp.click();

    // When both walks report arrival, the replaced walk first
    arriveWalk(0);
    arriveWalk(1);

    // Then objectClick is reported once for lamp and never for the replaced boy-door
    expect(objectClicks()).toHaveLength(1);
    expect(emit).toHaveBeenCalledWith('objectClick', expect.objectContaining({ id: 'lamp' }));
    expect(emit).not.toHaveBeenCalledWith('objectClick', expect.objectContaining({ id: 'boy-door' }));
  });

  it('ignores a stale arrival report for a replaced target', () => {
    // Given boy-door was clicked and then replaced by lamp
    door.click();
    lamp.click();

    // When only the abandoned boy-door walk reports arrival
    arriveWalk(0);

    // Then no objectClick is emitted for boy-door
    expect(emit).not.toHaveBeenCalledWith('objectClick', expect.objectContaining({ id: 'boy-door' }));
  });
});
