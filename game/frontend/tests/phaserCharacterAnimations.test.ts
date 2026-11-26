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
