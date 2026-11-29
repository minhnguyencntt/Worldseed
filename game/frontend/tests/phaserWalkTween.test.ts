import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { CharacterSpec } from '@game/content/schema';
import type { AssetManifest } from '@game/assets/manifest';
import type { SceneObject } from '@game/entities/SceneObject';
import type { InputLayer } from '../src/phaser/input';
import { createCharacters, type Characters } from '../src/phaser/characters';
import { startBoyWalk } from '../src/phaser/boyWalk';

// startBoyWalk is a spy: the test checks the delegation from characters walkTo, not the walk itself.
vi.mock('../src/phaser/boyWalk', async () => ({
  ...(await vi.importActual<typeof import('../src/phaser/boyWalk')>('../src/phaser/boyWalk')),
  startBoyWalk: vi.fn(),
}));

// Phaser is a browser canvas runtime, so only the constants characters.ts reads are faked.
vi.mock('phaser', () => ({
  default: { Animations: { Events: { ANIMATION_COMPLETE: 'animationcomplete' } } },
}));

type FakeSprite = Record<string, unknown> & { x: number };

// The characters walk entry point: it takes an object and an arrival callback, and delegates to startBoyWalk.
interface CharacterWalk {
  walkTo(target: SceneObject, onArrive: () => void): void;
}

// A chainable fake sprite that keeps its x position, so the test can check the boy's x is never written.
function makeSprite(x: number): FakeSprite {
  const sprite: FakeSprite = { x };
  for (const method of ['setOrigin', 'setScale', 'setDepth', 'setInteractive', 'play', 'once', 'on', 'off', 'removeAllListeners']) {
    sprite[method] = vi.fn(() => sprite);
  }
  sprite.destroy = vi.fn();
  return sprite;
}

// Fake scene: textures exist, anims are recorded, add.sprite keeps the x it was given, and tweens.add records its config.
function makeScene() {
  const sprites: FakeSprite[] = [];
  const animKeys = new Set<string>();
  const scene = {
    add: {
      sprite: vi.fn((x: number) => {
        const sprite = makeSprite(x);
        sprites.push(sprite);
        return sprite;
      }),
    },
    anims: {
      exists: vi.fn((key: string) => animKeys.has(key)),
      create: vi.fn((config: { key: string }) => {
        animKeys.add(config.key);
      }),
      generateFrameNumbers: vi.fn(() => []),
      remove: vi.fn((key: string) => {
        animKeys.delete(key);
      }),
    },
    textures: { exists: vi.fn((_key: string) => true) },
    tweens: {
      add: vi.fn((_config: Record<string, unknown>) => ({})),
    },
  };
  return { scene, sprites };
}

// Manifest with one spritesheet asset laid out like the boy sheet.
const manifest = {
  assets: [
    {
      id: 'character:boy',
      path: 'boy-sheet.svg',
      type: 'spritesheet',
      frames: { frameWidth: 32, frameHeight: 48, frameCount: 13 },
      animations: {
        'walk-left': { frames: [0, 1, 2, 3], frameRate: 10, repeat: -1 },
        'walk-right': { frames: [4, 5, 6, 7], frameRate: 10, repeat: -1 },
        idle: { frames: [8, 9], frameRate: 4, repeat: -1 },
        interact: { frames: [10, 11, 12], frameRate: 8, repeat: 0 },
      },
      origin: { x: 0.5, y: 1 },
    },
  ],
} as unknown as AssetManifest;

// The boy spec places him at x 40, but characters spawns the boy at its floor x (150), so tests read his x before the walk.
const boySpec: CharacterSpec = {
  id: 'boy',
  name: 'The Boy',
  position: { x: 40, y: 140 },
  scale: 1,
  layer: 'characters',
  animations: {
    idle: { asset: 'character:boy', animation: 'idle' },
    walk: { asset: 'character:boy', animation: 'walk-left' },
    interact: { asset: 'character:boy', animation: 'interact' },
  },
};

// A desk object as a SceneObject: the walk target the characters walk receives.
const desk = {
  spec: {
    id: 'desk',
    position: { x: 50, y: 0 },
    interactionBounds: { x: 100, y: 0, width: 40, height: 20 },
    actions: [{ id: 'inspect' }],
  },
  isFocused: false,
} as unknown as SceneObject;

const created: Characters[] = [];

// Builds the characters for a scene with the boy at its spawn x and records them for teardown.
function setup() {
  const { scene, sprites } = makeScene();
  const input = { bindCharacter: vi.fn() };
  const characters = createCharacters(
    scene as unknown as Phaser.Scene,
    [boySpec],
    manifest,
    (id) => id,
    input as unknown as InputLayer,
  );
  created.push(characters);
  return { scene, sprites, characters };
}

beforeEach(() => {
  vi.mocked(startBoyWalk).mockClear();
});

afterEach(() => {
  // Unsubscribe from the shared event bridge so no listener leaks into the next test.
  for (const characters of created.splice(0)) characters.dispose();
});

describe('characters walkTo delegates to startBoyWalk', () => {
  it('Given the boy at its spawn x, When walkTo is called with a target and onArrive, Then startBoyWalk is called once with the scene, the target and onArrive', () => {
    // Given the characters for a scene whose boy sprite is at its spawn x
    const { scene, characters } = setup();
    const onArrive = vi.fn();
    // When walkTo is called with the desk and an arrival callback
    (characters as unknown as CharacterWalk).walkTo(desk, onArrive);
    // Then startBoyWalk is called exactly once with the scene, the same target, the same arrival callback and no y (the optional fourth argument is undefined)
    expect(startBoyWalk).toHaveBeenCalledTimes(1);
    expect(startBoyWalk).toHaveBeenCalledWith(scene, desk, onArrive, undefined);
  });

  it('Given the boy at its spawn x, When walkTo is called, Then the boy sprite keeps its x and no boy tween is added by characters', () => {
    // Given the characters for a scene whose boy sprite is at its spawn x
    const { scene, sprites, characters } = setup();
    const boy = sprites[0]!;
    const startX = boy.x;
    // When walkTo is called with the desk and an arrival callback
    (characters as unknown as CharacterWalk).walkTo(desk, vi.fn());
    // Then the boy sprite x is unchanged from its spawn x and characters adds no tween on the boy
    expect(boy.x).toBe(startX);
    expect(scene.tweens.add).not.toHaveBeenCalled();
  });
});
