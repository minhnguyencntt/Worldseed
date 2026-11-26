import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BootScene } from '../src/phaser/BootScene';
import { useGameStore } from '../src/store/gameStore';
import { phaserToReact } from '../src/phaser/events';
import { buildScene } from '@game/engine/buildScene';

// One shared call log: the emit spy and the Characters.play spy both push into it, so the order of calls is observable.
const callLog = vi.hoisted(() => [] as string[]);
const playSpy = vi.hoisted(() => vi.fn((_target: string, name: string) => {
  if (name === 'interact') callLog.push('interact');
}));

// Phaser is a browser canvas runtime; create() and update() only need Scene.events, tweens, input and the SHUTDOWN constant.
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

// Content is mocked so the test does not parse YAML: one object at x=50 and the boy starting at x=0.
vi.mock('../src/runtime/content', () => ({
  scene: {
    id: 'bedroom',
    title: 'Bedroom',
    objects: [],
    dialogue: [],
    openingDialogue: [],
    characters: [{ id: 'boy', position: { x: 0 } }],
  },
  sceneSpec: { id: 'bedroom', objects: [] },
  manifest: { version: 1, assets: [] },
  world: { id: 'the-boys-room', startScene: 'bedroom' },
}));

// Only buildScene is replaced, so the scene holds one fake object; moveFocus stays real.
vi.mock('@game/engine/buildScene', async (orig) => ({
  ...(await orig<typeof import('@game/engine/buildScene')>()),
  buildScene: vi.fn(),
}));
// Characters is replaced by a fake whose play method is the spy that records the interact call.
vi.mock('../src/phaser/characters', () => ({
  createCharacters: vi.fn(() => ({ sprites: [], play: playSpy, dispose: vi.fn() })),
}));
vi.mock('@game/engine/buildEffects', () => ({ buildEffects: vi.fn(() => []), destroyEffects: vi.fn() }));
vi.mock('@game/engine/playSceneTransition', () => ({ playSceneTransition: vi.fn() }));
vi.mock('../src/phaser/renderContext', () => ({ createPhaserRenderContext: vi.fn(() => ({})) }));
vi.mock('../src/phaser/effectContext', () => ({ createPhaserEffectContext: vi.fn(() => ({})) }));

type FakeScene = { events: { once: ReturnType<typeof vi.fn> } };

// Fake scene object: onInteract keeps the handler so the test can click the object like a player would.
const makeFakeObject = () => {
  const focusState = { isFocused: false };
  const interact: { handler: (() => void) | null } = { handler: null };
  return {
    spec: { id: 'bookshelf', position: { x: 50 } },
    isVisible: true,
    get isFocused(): boolean {
      return focusState.isFocused;
    },
    getBounds: () => ({ x: 40, y: 10, width: 20, height: 30 }),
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

describe('BootScene arrival order (emit_before_interact)', () => {
  let boot: BootScene;
  let fake: ReturnType<typeof makeFakeObject>;
  let emitSpy: ReturnType<typeof vi.spyOn>;

  const scene = () => boot as unknown as FakeScene;

  const shutdownHandler = () =>
    scene().events.once.mock.calls.find(([event]) => event === 'shutdown')?.[1] as (() => void) | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    callLog.length = 0;
    fake = makeFakeObject();
    vi.mocked(buildScene).mockReturnValue([fake] as unknown as ReturnType<typeof buildScene>);
    useGameStore.setState({ state: null, focusedObjectId: null });

    // The emit spy records 'emit' only for objectClick and still calls the real emit.
    const realEmit = phaserToReact.emit.bind(phaserToReact) as (...args: unknown[]) => unknown;
    emitSpy = vi.spyOn(phaserToReact, 'emit').mockImplementation(((...args: unknown[]) => {
      if (args[0] === 'objectClick') callLog.push('emit');
      return realEmit(...args);
    }) as never);

    boot = new BootScene();
    boot.create();
  });

  afterEach(() => {
    shutdownHandler()?.();
    emitSpy.mockRestore();
    useGameStore.setState({ state: null, focusedObjectId: null });
  });

  it('emit_before_interact: Given a clicked object, When the boy arrives, Then objectClick is emitted before the interact play call', () => {
    // Click the object, then advance the boy's walk until he arrives (update runs every frame in Phaser).
    fake.click();
    for (let i = 0; i < 10 && callLog.length === 0; i++) {
      boot.update(0, 1000);
    }

    expect(callLog).toEqual(['emit', 'interact']);
    expect(playSpy).toHaveBeenCalledWith('boy', 'interact');
  });
});
