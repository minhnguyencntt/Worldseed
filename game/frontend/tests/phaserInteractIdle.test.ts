import { beforeEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { CharacterSpec } from '@game/content/schema';
import type { AssetManifest } from '@game/assets/manifest';
import { BootScene } from '../src/phaser/BootScene';
import { createCharacters, type Characters } from '../src/phaser/characters';
import type { SceneObject } from '@game/entities/SceneObject';
import { performObjectAction } from '../src/runtime/objectActions';
import boyEntryFixture from './fixtures/boy-sheet-entry.json';

// The walk controller is replaced so the test decides when the boy has arrived.
const walk = vi.hoisted(() => ({
  setTarget: vi.fn(),
  update: vi.fn(),
}));

vi.mock('../src/phaser/boyWalkController', () => ({
  createBoyWalkController: () => walk,
}));

// performObjectAction is an external runtime dependency: it is replaced so only the call order is observed.
vi.mock('../src/runtime/objectActions', () => ({
  performObjectAction: vi.fn(() => []),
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

// Fake sprite: play and once are spies; once keeps every listener so the test can fire the complete event itself.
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
function startBoyWalkToBed(): { boot: BootScene; sprite: FakeSprite; characters: Characters } {
  const boot = new BootScene();
  const internals = boot as unknown as BootSceneInternals;
  const sprite = makeSprite();
  const characters = makeCharacters(sprite);
  internals.characters = characters;
  internals.walkDriver.select('bed', BOUNDS);
  internals.walkDriver.setTarget(150);
  // startBoyWalk takes the clicked SceneObject and the arrival callback, as input.ts passes them.
  const bed = { spec: { id: 'bed', position: { x: 150 } } } as unknown as SceneObject;
  internals.walkDriver.start(bed, () => internals.walkDriver.arrive?.(bed));
  return { boot, sprite, characters };
}

// The listener registered for the interact clip's own complete event, keyed `animationcomplete-<interact key>`.
function interactCompleteListener(sprite: FakeSprite): (() => void) | undefined {
  const entry = sprite.once.mock.calls.find(([event]) => event === 'animationcomplete-interact');
  return entry?.[1] as (() => void) | undefined;
}

describe('boy interact then idle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    walk.update.mockReturnValue({ x: 0, arrivedId: null });
  });

  it('action runs before interact', () => {
    // Given a boy walk to the clicked object 'bed' has started
    const { boot, sprite } = startBoyWalkToBed();
    // When the boy arrives and the arrival callback runs
    walk.update.mockReturnValue({ x: 150, arrivedId: 'bed' });
    boot.update(0, 16);
    // Then performObjectAction is invoked before play('interact') on the boy
    const actionOrder = vi.mocked(performObjectAction).mock.invocationCallOrder[0];
    const interactIndex = sprite.play.mock.calls.findIndex((c) => c[0] === 'interact');
    expect(interactIndex, 'play call for interact').toBeGreaterThanOrEqual(0);
    expect(actionOrder, 'performObjectAction invocation').toBeDefined();
    expect(actionOrder).toBeLessThan(sprite.play.mock.invocationCallOrder[interactIndex]!);
  });

  it('idle starts only after interact completes', () => {
    // Given a real characters module with a fake boy sprite
    const sprite = makeSprite();
    const characters = makeCharacters(sprite);
    // And the scene start idle play has been cleared, so only calls made by interactThenIdle are counted
    sprite.play.mockClear();
    // When interactThenIdle runs
    characters.interactThenIdle();
    // Then play('idle') has not been called before the interact complete listener fires
    expect(sprite.play.mock.calls.filter((c) => c[0] === 'idle')).toHaveLength(0);
    // When the stored interact complete listener fires
    const complete = interactCompleteListener(sprite);
    expect(complete, 'animationcomplete-interact listener').toBeTypeOf('function');
    complete!();
    // Then play('idle') is called exactly once
    expect(sprite.play.mock.calls.filter((c) => c[0] === 'idle')).toHaveLength(1);
  });
});
