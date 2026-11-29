import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { CharacterSpec } from '@game/content/schema';
import type { AssetManifest } from '@game/assets/manifest';
import type { SceneObject } from '@game/entities/SceneObject';
import type { InputLayer } from '../src/phaser/input';
import { createCharacters, type Characters } from '../src/phaser/characters';
import { startBoyWalk } from '../src/phaser/boyWalk';

// startBoyWalk is a spy: facing, the walk clip and arrival are owned by boyWalk.ts, so this file checks only the delegation.
vi.mock('../src/phaser/boyWalk', async () => ({
  ...(await vi.importActual<typeof import('../src/phaser/boyWalk')>('../src/phaser/boyWalk')),
  startBoyWalk: vi.fn(),
}));

// Phaser is a browser canvas runtime, so only the constants characters.ts reads are faked.
vi.mock('phaser', () => ({
  default: { Animations: { Events: { ANIMATION_COMPLETE: 'animationcomplete' } } },
}));

type FakeSprite = Record<string, unknown> & { x: number };

// One ordered log shared by the sprite and the scene, so any play or tween call made by characters can be seen.
interface CallLog {
  entries: string[];
}

// The characters walk entry point: it takes an object and an arrival callback, and delegates to startBoyWalk.
interface CharacterWalk {
  walkTo(target: SceneObject, onArrive: () => void): void;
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
// and tweens.add is recorded so the test can prove characters adds no boy tween.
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

// The boy spec places him at x 40, but characters spawns the boy at its floor x (150), so tests read his x before the walk.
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

// A desk object as a SceneObject: the walk target the characters walk receives. Its walk x is 120.
const desk = {
  spec: {
    id: 'desk',
    position: { x: 50, y: 0 },
    interactionBounds: { x: 100, y: 0, width: 40, height: 20 },
    actions: [{ id: 'inspect' }],
  },
  isFocused: false,
} as unknown as SceneObject;

// An object whose walk x (its interaction bounds' centre) is the given x.
const objectAt = (x: number): SceneObject =>
  ({ ...desk, spec: { ...desk.spec, interactionBounds: { x: x - 20, y: 0, width: 40, height: 20 } } }) as unknown as SceneObject;

const created: Characters[] = [];

// Builds the characters for a scene with the boy at its spawn x and records them for teardown.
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
  // Spawn-time idle plays are not part of a walk, so the walk log starts from an empty log.
  log.entries.length = 0;
  return { scene, sprites, characters, log };
}

beforeEach(() => {
  vi.mocked(startBoyWalk).mockClear();
});

afterEach(() => {
  // Unsubscribe from the shared event bridge so no listener leaks into the next test.
  for (const characters of created.splice(0)) characters.dispose();
});

describe('characters walkTo leaves facing and the walk clip to startBoyWalk', () => {
  it('Given the boy at its spawn x, When walkTo is called with the desk, Then characters plays no walk clip itself', () => {
    // Given the characters for a scene whose boy sprite is at its spawn x
    const { characters, log, sprites } = setup();
    const startX = sprites[0]!.x;
    // When walkTo is called with the desk and an arrival callback
    (characters as unknown as CharacterWalk).walkTo(desk, vi.fn());
    // Then the boy's x is unchanged by characters, and no play call is made by characters: startBoyWalk owns the walk clip and the facing before the first step
    expect(sprites[0]!.x).toBe(startX);
    expect(log.entries).toEqual([]);
  });

  it('Given the boy at its spawn x, When walkTo is called toward a target left of him and then one right of him, Then each call is handed to startBoyWalk with its own callback', () => {
    // Given the characters for a scene whose boy sprite is at its spawn x
    const { characters } = setup();
    const leftOnArrive = vi.fn();
    const rightOnArrive = vi.fn();
    const leftTarget = objectAt(10);
    const rightTarget = objectAt(160);
    // When walkTo is called once toward x 10 and once toward x 160
    (characters as unknown as CharacterWalk).walkTo(leftTarget, leftOnArrive);
    (characters as unknown as CharacterWalk).walkTo(rightTarget, rightOnArrive);
    // Then startBoyWalk receives each target and its own arrival callback, in order, with no y (the fourth argument is undefined), so facing is decided in boyWalk.ts
    expect(startBoyWalk).toHaveBeenCalledTimes(2);
    expect(vi.mocked(startBoyWalk).mock.calls[0]).toEqual([expect.anything(), leftTarget, leftOnArrive, undefined]);
    expect(vi.mocked(startBoyWalk).mock.calls[1]).toEqual([expect.anything(), rightTarget, rightOnArrive, undefined]);
  });

  it('Given the boy at its spawn x, When walkTo is called, Then characters adds no tween on the boy and arrival is not run by characters', () => {
    // Given the characters for a scene whose boy sprite is at its spawn x
    const { scene, characters } = setup();
    const onArrive = vi.fn();
    // When walkTo is called with the desk and the arrival callback
    (characters as unknown as CharacterWalk).walkTo(desk, onArrive);
    // Then no tween is added, and the arrival callback has not run, since startBoyWalk alone decides when the walk arrives
    expect(scene.tweens.add).not.toHaveBeenCalled();
    expect(onArrive).not.toHaveBeenCalled();
  });

  it('Given the boy at its spawn x, When walkTo is called with a target at x 40, Then the call is still delegated to startBoyWalk', () => {
    // Given the characters for a scene whose boy sprite is at its spawn x, and a target whose walk x is 40
    const { characters, log } = setup();
    // When walkTo is called with that target
    (characters as unknown as CharacterWalk).walkTo(objectAt(40), vi.fn());
    // Then startBoyWalk is called once and characters still plays nothing
    expect(startBoyWalk).toHaveBeenCalledTimes(1);
    expect(log.entries).toEqual([]);
  });
});
