import { beforeEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { CharacterSpec } from '@game/content/schema';
import type { AssetManifest } from '@game/assets/manifest';
import { BootScene } from '../src/phaser/BootScene';
import { createCharacters, type Characters } from '../src/phaser/characters';
import type { SceneObject } from '@game/entities/SceneObject';
import { phaserToReact } from '../src/phaser/events';
import boyEntryFixture from './fixtures/boy-sheet-entry.json';

// The walk controller is replaced so the test decides when the boy has arrived.
const walk = vi.hoisted(() => ({
  setTarget: vi.fn(),
  update: vi.fn(),
}));

vi.mock('../src/phaser/boyWalkController', () => ({
  createBoyWalkController: () => walk,
}));

// Phaser is a browser canvas runtime, so it is replaced with a minimal fake: scene, scenes and animation constants.
vi.mock('phaser', () => ({
  default: {
    Scene: class {
      events = { once: vi.fn() };
      tweens = { killAll: vi.fn() };
    },
    Scenes: { Events: { SHUTDOWN: 'shutdown' } },
    Animations: { Events: { ANIMATION_COMPLETE: 'animationcomplete' } },
  },
}));

// Content is replaced with empty data; the test drives BootScene's walk and arrival path directly.
vi.mock('../src/runtime/content', () => ({
  world: {},
  scene: {},
  manifest: { assets: [] },
  sceneSpec: {},
}));

const BOUNDS = { x: 100, y: 100, width: 40, height: 40 } as const;
const SHEET_KEY = 'character:boy-sheet';

// Internal fields BootScene uses for a walk; set through the same driver the input layer calls.
interface BootSceneInternals {
  characters: Characters | null;
  walkDriver: {
    select: (id: string, bounds: typeof BOUNDS) => void;
    setTarget: (x: number) => void;
    start: (target: SceneObject, onArrive: () => void) => void;
    arrive?: (target: SceneObject) => void;
  };
}

type FakeSprite = {
  play: ReturnType<typeof vi.fn>;
  once: ReturnType<typeof vi.fn>;
  setOrigin: ReturnType<typeof vi.fn>;
  setScale: ReturnType<typeof vi.fn>;
  setDepth: ReturnType<typeof vi.fn>;
  setInteractive: ReturnType<typeof vi.fn>;
};

// The boy spec: every state points at the sheet entry, so the boy sprite is drawn from the sheet.
const boySpec = {
  id: 'boy',
  name: 'The Boy',
  position: { x: 150, y: 140 },
  scale: 1,
  layer: 'characters',
  animations: {
    idle: { asset: SHEET_KEY, animation: 'idle' },
    walk: { asset: SHEET_KEY, animation: 'walk-left' },
    interact: { asset: SHEET_KEY, animation: 'interact' },
  },
} as unknown as CharacterSpec;

// Fake Phaser scene whose add.sprite returns one fake boy sprite; its play and once are spies.
function makeSprite(): FakeSprite {
  const sprite = {
    play: vi.fn(),
    once: vi.fn(),
    setOrigin: vi.fn(),
    setScale: vi.fn(),
    setDepth: vi.fn(),
    setInteractive: vi.fn(),
  };
  for (const method of ['setOrigin', 'setScale', 'setDepth', 'setInteractive'] as const) {
    sprite[method].mockReturnValue(sprite);
  }
  return sprite;
}

// Builds the real characters module on the fake scene, with the boy sheet manifest entry.
function makeCharacters(sprite: FakeSprite): Characters {
  const scene = {
    add: { sprite: vi.fn(() => sprite) },
    anims: {
      exists: vi.fn(() => false),
      create: vi.fn(),
      generateFrameNumbers: vi.fn((_key: string, cfg: { frames: number[] }) => cfg.frames),
      remove: vi.fn(),
    },
    textures: { exists: vi.fn(() => true) },
    tweens: { add: vi.fn() },
  };
  const manifest = { version: 1, assets: [JSON.parse(JSON.stringify(boyEntryFixture))] } as unknown as AssetManifest;
  const input = { bindCharacter: vi.fn() };
  return createCharacters(
    scene as unknown as Phaser.Scene,
    [boySpec],
    manifest,
    (id) => id,
    input as unknown as Parameters<typeof createCharacters>[4],
  );
}

// Builds a BootScene whose characters are the real characters module on a fake sprite, and starts a boy walk to object 'bed'.
function startBoyWalkToBed(): { boot: BootScene; sprite: FakeSprite } {
  const boot = new BootScene();
  const internals = boot as unknown as BootSceneInternals;
  const sprite = makeSprite();
  internals.characters = makeCharacters(sprite);
  internals.walkDriver.select('bed', BOUNDS);
  internals.walkDriver.setTarget(150);
  // startBoyWalk takes the clicked SceneObject and the arrival callback, as input.ts passes them.
  const bed = { spec: { id: 'bed', position: { x: 150 } } } as unknown as SceneObject;
  internals.walkDriver.start(bed, () => internals.walkDriver.arrive?.(bed));
  return { boot, sprite };
}

// Fires every animationcomplete handler registered on the sprite, passing the completed animation.
function completeAnimation(sprite: FakeSprite, key: string): void {
  for (const [event, handler] of sprite.once.mock.calls) {
    if (event === 'animationcomplete') (handler as (anim: { key: string }) => void)({ key });
  }
}

describe('boy arrival order and return to idle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    walk.update.mockReturnValue({ x: 0, arrivedId: null });
  });

  it('objectClick is emitted after interact starts', () => {
    // Given a boy walk to the clicked object 'bed' has started
    const { boot, sprite } = startBoyWalkToBed();
    const emit = vi.spyOn(phaserToReact, 'emit');
    // When the boy arrives at the object
    walk.update.mockReturnValue({ x: 150, arrivedId: 'bed' });
    boot.update(0, 16);
    // Then the interact play call on the boy sprite happens before the objectClick emit
    const interactPlay = sprite.play.mock.calls.find((c) => c[0] === 'interact');
    expect(interactPlay, 'play call for interact').toBeDefined();
    const interactOrder = sprite.play.mock.invocationCallOrder[sprite.play.mock.calls.indexOf(interactPlay!)];
    const objectClickCalls = emit.mock.calls.filter((c) => c[0] === 'objectClick');
    expect(objectClickCalls).toHaveLength(1);
    const objectClickOrder = emit.mock.invocationCallOrder[emit.mock.calls.indexOf(objectClickCalls[0])];
    expect(interactOrder).toBeLessThan(objectClickOrder);
    // And the objectClick payload is unchanged: the clicked id and its bounds
    expect(objectClickCalls[0][1]).toEqual({ id: 'bed', bounds: BOUNDS });
    emit.mockRestore();
  });

  it('interact returns the boy to idle', () => {
    // Given the boy has arrived and interact has started on the boy sprite
    const { boot, sprite } = startBoyWalkToBed();
    walk.update.mockReturnValue({ x: 150, arrivedId: 'bed' });
    boot.update(0, 16);
    sprite.play.mockClear();
    // When the interact clip completes
    completeAnimation(sprite, 'interact');
    // Then the boy plays the idle clip by its manifest name
    expect(sprite.play).toHaveBeenCalledWith('idle');
  });
});
