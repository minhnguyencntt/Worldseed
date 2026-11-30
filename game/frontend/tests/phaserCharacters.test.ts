import { afterEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { CharacterSpec } from '@game/content/schema';
import type { AssetManifest } from '@game/assets/manifest';
import type { InputLayer } from '../src/phaser/input';
import { createCharacters, type BoyAnimation, type Characters } from '../src/phaser/characters';
import { reactToPhaser } from '../src/phaser/events';
import { clampFloorX, FLOOR_MIN_X } from '../src/phaser/boyWalk';
import { BOY_FEET_Y, FLOOR_TOP_Y, FLOOR_BOTTOM_Y } from '../src/layout/roomLayout';

// Phaser is a browser canvas runtime, so only the constants characters.ts reads are faked.
// The event bridge is the real module: playAnimation is emitted through reactToPhaser.
vi.mock('phaser', () => ({
  default: { Animations: { Events: { ANIMATION_COMPLETE: 'animationcomplete' } } },
}));

type FakeSprite = Record<string, unknown>;

// A chainable fake sprite: every Phaser setter returns the same object so call chains resolve.
function makeSprite(): FakeSprite {
  const sprite: FakeSprite = {};
  for (const method of ['setOrigin', 'setScale', 'setDepth', 'setInteractive', 'play', 'once', 'on', 'off', 'removeAllListeners']) {
    sprite[method] = vi.fn(() => sprite);
  }
  sprite.destroy = vi.fn();
  return sprite;
}

// Fake scene: textures always exist, anims record created keys, and add.sprite returns fresh sprites.
function makeScene() {
  const sprites: FakeSprite[] = [];
  const animKeys = new Set<string>();
  const scene = {
    add: {
      sprite: vi.fn(() => {
        const sprite = makeSprite();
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
  };
  return { scene, sprites };
}

// Manifest with one spritesheet asset laid out like the boy sheet: walk-left, walk-right, idle, interact.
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

const boySpec: CharacterSpec = {
  id: 'boy',
  name: 'The Boy',
  position: { x: 150, y: 140 },
  scale: 1,
  layer: 'characters',
  animations: {
    idle: { asset: 'character:boy', animation: 'idle' },
    walk: { asset: 'character:boy', animation: 'walk-left' },
    interact: { asset: 'character:boy', animation: 'interact' },
  },
};

const created: Characters[] = [];

// Builds the characters for a scene with the given specs and records them for teardown.
function setup(specs: CharacterSpec[] = [boySpec]) {
  const { scene, sprites } = makeScene();
  const input = { bindCharacter: vi.fn() };
  const characters = createCharacters(
    scene as unknown as Phaser.Scene,
    specs,
    manifest,
    (id) => id,
    input as unknown as InputLayer,
  );
  created.push(characters);
  return { scene, sprites, input, characters };
}

afterEach(() => {
  // Unsubscribe from the shared event bridge so no listener leaks into the next test.
  for (const characters of created.splice(0)) characters.dispose();
});

describe('spawn', () => {
  it('creates one sprite per spec and plays idle', () => {
    // Given a scene with the boy spec and a manifest whose idle animation exists
    // When createCharacters runs for that one spec
    const { scene, sprites, input } = setup();
    // Then exactly one sprite is added at the spec position with the spritesheet key
    expect(scene.add.sprite).toHaveBeenCalledTimes(1);
    expect(scene.add.sprite).toHaveBeenCalledWith(150, BOY_FEET_Y, 'character:boy');
    // And the sprite plays the idle animation keyed as `${asset}:${animation}`
    expect(sprites[0]!.play).toHaveBeenCalledWith('character:boy:idle');
    // And the character is bound to the input layer with its spec id
    expect(input.bindCharacter).toHaveBeenCalledWith(sprites[0], 'boy', expect.any(Function));
  });
});

describe('boy placement', () => {
  it('places the boy at x 150 with feet y inside the floor band', () => {
    // Given a scene with the boy spec
    // When createCharacters runs
    const { scene } = setup();
    const calls = scene.add.sprite.mock.calls as unknown as unknown[][];
    const [x, y] = calls[0] as [number, number];
    // Then the boy sprite is created at x 150 and BOY_FEET_Y (depth sort feet y)
    expect(x).toBe(150);
    expect(y).toBe(BOY_FEET_Y);
    // And y lies inside the floor band
    expect(y).toBeGreaterThanOrEqual(FLOOR_TOP_Y);
    expect(y).toBeLessThanOrEqual(FLOOR_BOTTOM_Y);
  });

  it('clamps a saved boy x of -50 to FLOOR_MIN_X', () => {
    // Given a saved boy x of -50, When clampFloorX runs, Then it is FLOOR_MIN_X
    expect(clampFloorX(-50)).toBe(FLOOR_MIN_X);
  });
});

describe('Characters.play', () => {
  it('starts the same-named animation for each of the four names', () => {
    // Given the boy character has been spawned
    const { sprites, characters } = setup();
    const play = sprites[0]!.play as ReturnType<typeof vi.fn>;
    // When play is called for walk-left, walk-right, idle and interact in turn
    for (const name of ['walk-left', 'walk-right', 'idle', 'interact'] as const) {
      characters.play('boy', name);
      // Then the sprite starts the animation under the same manifest name (dash form, no prefix)
      expect(play).toHaveBeenLastCalledWith(name, true);
    }
  });

  it('new: boy keys never flip the sprite', () => {
    // Given the boy character has been spawned, with a mock setFlipX on its sprite
    const { sprites, characters } = setup();
    const boy = sprites[0]!;
    boy.setFlipX = vi.fn(() => boy);
    const play = boy.play as ReturnType<typeof vi.fn>;
    play.mockClear();
    // When play is called with walk-left, walk-right, interact and idle in order
    for (const name of ['walk-left', 'walk-right', 'interact', 'idle'] as const) {
      characters.play('boy', name);
    }
    // Then the sprite plays each key with true, in that order
    expect(play.mock.calls).toEqual([
      ['walk-left', true],
      ['walk-right', true],
      ['interact', true],
      ['idle', true],
    ]);
    // And setFlipX is never called across the four keys
    expect(boy.setFlipX).not.toHaveBeenCalled();
  });
});

describe('playAnimation', () => {
  it('plays the interact animation on the target character', () => {
    // Given the boy character has been spawned and its idle play call cleared
    const { sprites } = setup();
    const play = sprites[0]!.play as ReturnType<typeof vi.fn>;
    play.mockClear();
    // When playAnimation is emitted for the boy with the interact name
    reactToPhaser.emit('playAnimation', { target: 'boy', name: 'interact' });
    // Then the sprite plays the interact animation under its manifest name
    expect(play).toHaveBeenCalledWith('interact', true);
  });

  it('ignores an unknown target and an unsupported animation name', () => {
    // Given the boy character has been spawned and its idle play call cleared
    const { sprites } = setup();
    const play = sprites[0]!.play as ReturnType<typeof vi.fn>;
    play.mockClear();
    // When playAnimation targets an unknown character id
    reactToPhaser.emit('playAnimation', { target: 'ghost', name: 'interact' });
    // Then no animation is played on the boy sprite
    expect(play).not.toHaveBeenCalled();
    // When playAnimation names an animation outside idle, walk and interact
    reactToPhaser.emit('playAnimation', { target: 'boy', name: 'dance' });
    // Then no animation is played on the boy sprite either
    expect(play).not.toHaveBeenCalled();
  });
});

describe('unknown names', () => {
  it('new: tests unknown names are ignored and the current animation stays walk-left', () => {
    // Given a boy whose manifest defines a walk-left clip, so walk-left is a playable state
    const walkManifest = {
      assets: [
        {
          id: 'character:boy',
          path: 'boy-sheet.svg',
          type: 'spritesheet',
          frames: { frameWidth: 32, frameHeight: 48, frameCount: 4 },
          animations: {
            idle: { frames: [0, 1], frameRate: 2, repeat: -1 },
            'walk-left': { frames: [0, 1, 2, 3], frameRate: 8, repeat: -1 },
          },
          origin: { x: 0.5, y: 1 },
        },
      ],
    } as unknown as AssetManifest;
    const walkSpec: CharacterSpec = {
      id: 'boy',
      name: 'The Boy',
      position: { x: 150, y: 140 },
      scale: 1,
      layer: 'characters',
      animations: {
        idle: { asset: 'character:boy', animation: 'idle' },
        walk: { asset: 'character:boy', animation: 'walk-left' },
      },
    };
    const { scene, sprites } = makeScene();
    const input = { bindCharacter: vi.fn() };
    const characters = createCharacters(
      scene as unknown as Phaser.Scene,
      [walkSpec],
      walkManifest,
      (id) => id,
      input as unknown as InputLayer,
    );
    created.push(characters);
    const play = sprites[0]!.play as ReturnType<typeof vi.fn>;
    play.mockClear();
    // When walk-left is requested, then an unknown name, an empty string and a wrong-case name follow
    characters.play('boy', 'walk-left');
    characters.play('boy', 'unknown' as BoyAnimation);
    characters.play('boy', '' as BoyAnimation);
    characters.play('boy', 'Walk-Left' as BoyAnimation);
    // Then anims play was called exactly once in total, for walk-left
    expect(play).toHaveBeenCalledTimes(1);
    // And the current animation is still walk-left (the last key played on the sprite)
    expect(play.mock.calls.at(-1)?.[0]).toBe('character:boy:walk-left');
  });
});

describe('after preload', () => {
  it('after preload the boy plays idle with repeat -1 on character:boy-sheet', () => {
    // Given the character:boy-sheet texture is registered and the sheet entry lists the four clips
    // (fixture copied from the real manifest entry: idle [0, 1], walk-right [2..5], walk-left [6..9], interact [10..12])
    const sheetManifest = {
      assets: [
        {
          id: 'character:boy-sheet',
          path: 'worlds/the-boys-room/characters/boy-sheet.png',
          type: 'spritesheet',
          frames: { frameWidth: 32, frameHeight: 48, frameCount: 13 },
          animations: {
            'walk-left': { frames: [6, 7, 8, 9] },
            'walk-right': { frames: [2, 3, 4, 5] },
            idle: { frames: [0, 1] },
            interact: { frames: [10, 11, 12] },
          },
          origin: { x: 0.5, y: 1 },
        },
      ],
    } as unknown as AssetManifest;
    const sheetSpec: CharacterSpec = {
      id: 'boy',
      name: 'The Boy',
      position: { x: 150, y: 140 },
      scale: 1,
      layer: 'characters',
      animations: {
        idle: { asset: 'character:boy-sheet', animation: 'idle' },
        walk: { asset: 'character:boy-sheet', animation: 'walk-left' },
        interact: { asset: 'character:boy-sheet', animation: 'interact' },
      },
    };
    const { scene, sprites } = makeScene();
    scene.textures.exists.mockImplementation((key: string) => key === 'character:boy-sheet');
    const input = { bindCharacter: vi.fn() };
    // When createCharacters runs after the preload
    const characters = createCharacters(
      scene as unknown as Phaser.Scene,
      [sheetSpec],
      sheetManifest,
      (id) => id,
      input as unknown as InputLayer,
    );
    created.push(characters);
    // Then the idle animation is registered under the manifest name, looping on the boy sheet texture
    expect(scene.anims.create).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'idle', texture: 'character:boy-sheet', repeat: -1 }),
    );
    // And the boy sprite is started on idle
    expect(sprites[0]!.play).toHaveBeenCalledWith('idle');
  });
});

describe('dispose', () => {
  it('destroys the sprite and stops responding to playAnimation', () => {
    // Given the boy character has been spawned
    const { sprites, characters } = setup();
    const play = sprites[0]!.play as ReturnType<typeof vi.fn>;
    const destroy = sprites[0]!.destroy as ReturnType<typeof vi.fn>;
    // When the characters are disposed
    characters.dispose();
    // Then the sprite is destroyed exactly once
    expect(destroy).toHaveBeenCalledTimes(1);
    // And a later playAnimation emit does not play anything on the destroyed sprite
    play.mockClear();
    reactToPhaser.emit('playAnimation', { target: 'boy', name: 'interact' });
    expect(play).not.toHaveBeenCalled();
  });
});

describe('manifest animation values', () => {
  it('takes frames and frameRate from the manifest', () => {
    // Given a manifest whose character:boy-sheet idle uses frames [2, 3] at frameRate 7
    const sheetManifest = {
      assets: [
        {
          id: 'character:boy-sheet',
          path: 'worlds/the-boys-room/characters/boy-sheet.png',
          type: 'spritesheet',
          frames: { frameWidth: 32, frameHeight: 48, frameCount: 14 },
          animations: {
            idle: { frames: [2, 3], frameRate: 7, repeat: -1 },
          },
          origin: { x: 0.5, y: 1 },
        },
      ],
    } as unknown as AssetManifest;
    const sheetSpec: CharacterSpec = {
      id: 'boy',
      name: 'The Boy',
      position: { x: 150, y: 140 },
      scale: 1,
      layer: 'characters',
      animations: {
        idle: { asset: 'character:boy-sheet', animation: 'idle' },
      },
    };
    const { scene } = makeScene();
    const input = { bindCharacter: vi.fn() };
    // When createCharacters builds the character from that manifest
    const characters = createCharacters(
      scene as unknown as Phaser.Scene,
      [sheetSpec],
      sheetManifest,
      (id) => id,
      input as unknown as InputLayer,
    );
    created.push(characters);
    // Then the frame numbers come from the manifest, not hardcoded values
    expect(scene.anims.generateFrameNumbers).toHaveBeenCalledWith('character:boy-sheet', { frames: [2, 3] });
    // And the Phaser animation is created with the manifest frameRate
    expect(scene.anims.create).toHaveBeenCalledWith(expect.objectContaining({ key: 'character:boy-sheet:idle', frameRate: 7 }));
  });
});
