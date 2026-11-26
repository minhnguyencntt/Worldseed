import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

const BOY_SHEET = 'character:boy-sheet';

// The real world manifest is the source of the boy sheet clips; nothing about frames is hard-coded here.
const worldManifest = JSON.parse(
  readFileSync(resolve(process.cwd(), '../public/assets/worlds/the-boys-room/manifest.json'), 'utf8'),
) as { assets: Array<Record<string, unknown>> };

const sheetEntry = worldManifest.assets.find((asset) => asset.id === BOY_SHEET);
if (!sheetEntry) throw new Error(`${BOY_SHEET} is missing from the world manifest`);

const manifest = { assets: [sheetEntry] } as unknown as AssetManifest;

const boySpec: CharacterSpec = {
  id: 'boy',
  name: 'The Boy',
  position: { x: 150, y: 140 },
  scale: 1,
  layer: 'characters',
  animations: {
    idle: { asset: BOY_SHEET, animation: 'idle' },
    walk: { asset: BOY_SHEET, animation: 'walk-left' },
    interact: { asset: BOY_SHEET, animation: 'interact' },
  },
} as unknown as CharacterSpec;

// Phaser double: anims records created keys, textures report the sheet as loaded, add.sprite returns chainable sprites.
function makeScene() {
  const animKeys = new Set<string>();
  const sprite = () => {
    const s: Record<string, unknown> = {};
    for (const method of ['setOrigin', 'setScale', 'setDepth', 'setInteractive', 'play', 'once', 'on', 'off', 'removeAllListeners']) {
      s[method] = vi.fn(() => s);
    }
    s.destroy = vi.fn();
    return s;
  };
  const anims = {
    exists: vi.fn((key: string) => animKeys.has(key)),
    create: vi.fn((config: { key: string }) => {
      animKeys.add(config.key);
    }),
    generateFrameNumbers: vi.fn(() => []),
    remove: vi.fn((key: string) => {
      animKeys.delete(key);
    }),
  };
  const scene = {
    add: { sprite: vi.fn(() => sprite()) },
    anims,
    textures: { exists: vi.fn((key: string) => key === BOY_SHEET) },
  };
  return { scene, anims };
}

const created: Characters[] = [];

function setup() {
  const { scene, anims } = makeScene();
  const input = { bindCharacter: vi.fn() };
  const characters = createCharacters(
    scene as unknown as Phaser.Scene,
    [boySpec],
    manifest,
    (id) => id,
    input as unknown as InputLayer,
  );
  created.push(characters);
  return { anims };
}

afterEach(() => {
  for (const characters of created.splice(0)) characters.dispose();
});

describe('createCharacters on the boy sheet', () => {
  it('registers four boy animations on character:boy-sheet', () => {
    // Given the world manifest's character:boy-sheet entry with the four boy clips
    // When createCharacters runs for the boy spec with a Phaser double
    const { anims } = setup();
    // Then exactly four animations are created on the animation manager
    expect(anims.create).toHaveBeenCalledTimes(4);
  });

  it('creates each boy animation with the manifest frame list on character:boy-sheet', () => {
    // Given the world manifest's character:boy-sheet entry with the four boy clips
    // When createCharacters runs for the boy spec with a Phaser double
    const { anims } = setup();
    // Then idle is created with frames [0, 1] on the boy sheet texture
    expect(anims.create).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'idle', frames: [0, 1].map((frame) => ({ key: BOY_SHEET, frame })) }),
    );
    // And walk-left is created with frames [6, 7, 8, 9] on the boy sheet texture
    expect(anims.create).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'walk-left', frames: [6, 7, 8, 9].map((frame) => ({ key: BOY_SHEET, frame })) }),
    );
    // And walk-right is created with frames [2, 3, 4, 5] on the boy sheet texture
    expect(anims.create).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'walk-right', frames: [2, 3, 4, 5].map((frame) => ({ key: BOY_SHEET, frame })) }),
    );
    // And interact is created with frames [10, 11, 12] on the boy sheet texture
    expect(anims.create).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'interact', frames: [10, 11, 12].map((frame) => ({ key: BOY_SHEET, frame })) }),
    );
  });
});

// Boy sprite double for Characters.play: records play calls and any flipX write, with chainable setters.
function setupBoySprite() {
  const sprite = {
    play: vi.fn(),
    setFlipX: vi.fn(),
    flipX: false,
    once: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    removeAllListeners: vi.fn(),
    destroy: vi.fn(),
  } as Record<string, unknown> & { play: ReturnType<typeof vi.fn>; setFlipX: ReturnType<typeof vi.fn>; flipX: boolean };
  for (const method of ['setOrigin', 'setScale', 'setDepth', 'setInteractive']) {
    sprite[method] = vi.fn(() => sprite);
  }
  const anims = {
    exists: vi.fn(() => false),
    create: vi.fn(),
    remove: vi.fn(),
    generateFrameNumbers: vi.fn(() => []),
  };
  const scene = {
    add: { sprite: vi.fn(() => sprite) },
    anims,
    textures: { exists: vi.fn((key: string) => key === BOY_SHEET), on: vi.fn(), off: vi.fn() },
  };
  const input = { bindCharacter: vi.fn() };
  const characters = createCharacters(
    scene as unknown as Phaser.Scene,
    [boySpec],
    manifest,
    (id) => id,
    input as unknown as InputLayer,
  );
  created.push(characters);
  // Creation-time idle plays are cleared so each test sees only its own play() call.
  sprite.play.mockClear();
  sprite.setFlipX.mockClear();
  return { sprite, characters };
}

describe('Characters.play on the boy sprite', () => {
  describe('walk keys', () => {
    it('plays walk-left on the boy sprite and leaves it unflipped', () => {
      // Given the boy sprite is idling unflipped on character:boy-sheet
      const { sprite, characters } = setupBoySprite();
      // When play('walk-left') is requested
      characters.play('boy', 'walk-left');
      // Then sprite.play is called with 'walk-left' and no flip is written
      expect(sprite.play).toHaveBeenCalledWith('walk-left', true);
      expect(sprite.setFlipX).not.toHaveBeenCalled();
      expect(sprite.flipX).toBe(false);
    });

    it('plays walk-right on the boy sprite and leaves it unflipped', () => {
      // Given the boy sprite is idling unflipped on character:boy-sheet
      const { sprite, characters } = setupBoySprite();
      // When play('walk-right') is requested
      characters.play('boy', 'walk-right');
      // Then sprite.play is called with 'walk-right' and no flip is written
      expect(sprite.play).toHaveBeenCalledWith('walk-right', true);
      expect(sprite.setFlipX).not.toHaveBeenCalled();
      expect(sprite.flipX).toBe(false);
    });
  });

  describe('interact and idle keys', () => {
    it('plays interact on the boy sprite with its own key', () => {
      // Given the boy sprite is idling unflipped on character:boy-sheet
      const { sprite, characters } = setupBoySprite();
      // When play('interact') is requested
      characters.play('boy', 'interact');
      // Then sprite.play is called with 'interact' and no flip is written
      expect(sprite.play).toHaveBeenCalledWith('interact', true);
      expect(sprite.setFlipX).not.toHaveBeenCalled();
    });

    it('plays idle on the boy sprite with its own key', () => {
      // Given the boy sprite is idling unflipped on character:boy-sheet
      const { sprite, characters } = setupBoySprite();
      // When play('idle') is requested
      characters.play('boy', 'idle');
      // Then sprite.play is called with 'idle' and no flip is written
      expect(sprite.play).toHaveBeenCalledWith('idle', true);
      expect(sprite.setFlipX).not.toHaveBeenCalled();
    });
  });
});
