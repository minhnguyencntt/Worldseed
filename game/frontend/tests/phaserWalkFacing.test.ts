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

// One ordered log shared by the sprite and the scene, so play calls and tweens.add calls can be compared by order.
interface CallLog {
  entries: string[];
}

// A chainable fake sprite that keeps its x position. Its play calls are written to the shared call log.
function makeSprite(x: number, log: CallLog): FakeSprite {
  const sprite: FakeSprite = { x };
  for (const method of ['setOrigin', 'setScale', 'setDepth', 'setInteractive', 'once', 'on', 'off', 'removeAllListeners']) {
    sprite[method] = vi.fn(() => sprite);
  }
  sprite.play = vi.fn((key: string) => {
    log.entries.push(`play:${key}`);
    return sprite;
  });
  sprite.destroy = vi.fn();
  return sprite;
}

// Fake scene: the boy sheet texture exists, anims are recorded, add.sprite keeps the x it was given,
// and tweens.add records its config and the order it ran in.
function makeScene(log: CallLog) {
  const sprites: FakeSprite[] = [];
  const animKeys = new Set<string>();
  const scene = {
    add: {
      sprite: vi.fn((x: number) => {
        const sprite = makeSprite(x, log);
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
      add: vi.fn((_config: Record<string, unknown>) => {
        log.entries.push('tweens.add');
        return {};
      }),
    },
  };
  return { scene, sprites };
}

// Manifest laid out like the live boy sheet: character:boy-sheet carries the four boy clips.
const manifest = {
  assets: [
    {
      id: 'character:boy-sheet',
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
    idle: { asset: 'character:boy-sheet', animation: 'idle' },
    walk: { asset: 'character:boy-sheet', animation: 'walk-left' },
    interact: { asset: 'character:boy-sheet', animation: 'interact' },
  },
};

const created: Characters[] = [];

// Builds the characters for a scene with the boy at x 40 and records them for teardown.
function setup() {
  const log: CallLog = { entries: [] };
  const { scene, sprites } = makeScene(log);
  const input = { bindCharacter: vi.fn() };
  const characters = createCharacters(
    scene as unknown as Phaser.Scene,
    [boySpec],
    manifest,
    (id) => id,
    input as unknown as InputLayer,
  );
  created.push(characters);
  // Spawn-time idle plays are not part of a walk, so the walk order starts from an empty log.
  log.entries.length = 0;
  return { scene, sprites, characters, log };
}

afterEach(() => {
  // Unsubscribe from the shared event bridge so no listener leaks into the next test.
  for (const characters of created.splice(0)) characters.dispose();
});

describe('facing before first step', () => {
  it('plays walk-right before the tween is added for walkTo(160) from x 40', () => {
    // Given the boy sprite at x 40 with the previous facing left
    // (a prior walk to the left sets it, and the sprite stays at x 40 in the fake)
    const { characters, log, sprites } = setup();
    expect(sprites[0]!.x).toBe(40);
    characters.walkTo(10, vi.fn());
    log.entries.length = 0;
    // When walkTo(160) is called
    characters.walkTo(160, vi.fn());
    // Then the first recorded call is play('walk-right'), and it comes before tweens.add
    expect(log.entries[0]).toBe('play:walk-right');
    expect(log.entries.indexOf('play:walk-right')).toBeLessThan(log.entries.indexOf('tweens.add'));
  });

  it('plays walk-left before the tween is added for walkTo(10) from x 40', () => {
    // Given the boy sprite at x 40
    const { characters, log } = setup();
    // When walkTo(10) is called
    characters.walkTo(10, vi.fn());
    // Then the first recorded call is play('walk-left'), and it comes before tweens.add
    expect(log.entries[0]).toBe('play:walk-left');
    expect(log.entries.indexOf('play:walk-left')).toBeLessThan(log.entries.indexOf('tweens.add'));
  });
});

describe('arrival only on tween complete', () => {
  it('calls onArrive zero times before onComplete and exactly once after it for walkTo(160)', () => {
    // Given the boy sprite at x 40
    const { scene, characters } = setup();
    const onArrive = vi.fn();
    // When walkTo(160, onArrive) is called
    characters.walkTo(160, onArrive);
    // Then onArrive has zero calls while the tween has not completed
    expect(onArrive).toHaveBeenCalledTimes(0);
    const config = scene.tweens.add.mock.calls[0]![0] as { onComplete: () => void };
    // When the recorded tween config's onComplete runs
    config.onComplete();
    // Then onArrive has exactly one call
    expect(onArrive).toHaveBeenCalledTimes(1);
  });

  it('keeps facing right for walkTo(40) from x 40', () => {
    // Given the boy sprite at x 40 with the initial previous facing right
    const { characters, log } = setup();
    // When walkTo(40) is called with the boy already at x 40
    characters.walkTo(40, vi.fn());
    // Then the equal-x case keeps facing right, so walk-right is the clip played
    expect(log.entries[0]).toBe('play:walk-right');
  });
});
