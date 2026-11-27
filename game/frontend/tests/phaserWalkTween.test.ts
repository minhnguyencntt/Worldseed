import { afterEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { CharacterSpec } from '@game/content/schema';
import type { AssetManifest } from '@game/assets/manifest';
import type { InputLayer } from '../src/phaser/input';
import { createCharacters, type Characters } from '../src/phaser/characters';

// Phaser is a browser canvas runtime, so only the constants characters.ts reads are faked.
vi.mock('phaser', () => ({
  default: { Animations: { Events: { ANIMATION_COMPLETE: 'animationcomplete' } } },
}));

type FakeSprite = Record<string, unknown> & { x: number };

// A chainable fake sprite that keeps its x position, so walkTo reads the spawn x as the start point.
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

// The boy is spawned at x 40 so that walkTo starts from 40, as the acceptance criteria describe.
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

const created: Characters[] = [];

// Builds the characters for a scene with the boy at x 40 and records them for teardown.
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

afterEach(() => {
  // Unsubscribe from the shared event bridge so no listener leaks into the next test.
  for (const characters of created.splice(0)) characters.dispose();
});

describe('walk tween duration', () => {
  it('tweens the boy sprite to x 160 over 2000 ms for walkTo(160) from x 40', () => {
    // Given the boy sprite spawned at x 40
    const { scene, sprites, characters } = setup();
    const boy = sprites[0]!;
    expect(boy.x).toBe(40);
    const onArrive = vi.fn();
    // When walkTo(160, onArrive) is called
    characters.walkTo(160, onArrive);
    // Then tweens.add is called exactly once
    expect(scene.tweens.add).toHaveBeenCalledTimes(1);
    const config = scene.tweens.add.mock.calls[0]![0] as { targets: unknown; x: number; duration: number };
    // And the tween targets the boy sprite itself
    expect(config.targets).toBe(boy);
    // And the tween moves x to 160
    expect(config.x).toBe(160);
    // And the tween duration is 2000 ms (abs(160 - 40) / 60 seconds)
    expect(config.duration).toBe(2000);
    // And the arrival callback has not run yet, because the tween has not completed
    expect(onArrive).not.toHaveBeenCalled();
  });

  it('tweens the boy sprite to x 10 over 500 ms for walkTo(10) from x 40', () => {
    // Given the boy sprite spawned at x 40
    const { scene, sprites, characters } = setup();
    const boy = sprites[0]!;
    // When walkTo(10) is called
    characters.walkTo(10, vi.fn());
    // Then tweens.add is called exactly once
    expect(scene.tweens.add).toHaveBeenCalledTimes(1);
    const config = scene.tweens.add.mock.calls[0]![0] as { targets: unknown; x: number; duration: number };
    // And the tween targets the boy sprite and moves x to 10
    expect(config.targets).toBe(boy);
    expect(config.x).toBe(10);
    // And the tween duration is 500 ms (abs(10 - 40) / 60 seconds)
    expect(config.duration).toBe(500);
  });
});

describe('zero distance walk', () => {
  it('records a tween duration of 0 ms when walkTo(40) is called with the boy already at x 40', () => {
    // Given the boy sprite spawned at x 40
    const { scene, sprites, characters } = setup();
    const boy = sprites[0]!;
    expect(boy.x).toBe(40);
    // When walkTo(40) is called
    characters.walkTo(40, vi.fn());
    // Then the recorded tween duration is 0 ms
    expect(scene.tweens.add).toHaveBeenCalledTimes(1);
    const config = scene.tweens.add.mock.calls[0]![0] as { targets: unknown; x: number; duration: number };
    expect(config.duration).toBe(0);
    // And the tween still targets the boy sprite at x 40
    expect(config.targets).toBe(boy);
    expect(config.x).toBe(40);
  });
});
