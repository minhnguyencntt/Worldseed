import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { AssetManifest } from '@game/assets/manifest';
import { createCharacters } from '../src/phaser/characters';
import boyEntryFixture from './fixtures/boy-sheet-entry.json';

// Phaser is a browser canvas runtime, so only the constant characters.ts reads is faked.
vi.mock('phaser', () => ({
  default: { Animations: { Events: { ANIMATION_COMPLETE: 'animationcomplete' } } },
}));

const SHEET_KEY = 'character:boy-sheet';
const BOY_ANIMATION_IDS = ['walk-left', 'walk-right', 'idle', 'interact'] as const;

type BoyEntry = {
  id: string;
  animations: Record<string, number[] | { frames: number[] } | undefined>;
  [field: string]: unknown;
};

// Returns a fresh deep copy of the generateArt entry so each test can change its own copy.
function freshEntry(): BoyEntry {
  return JSON.parse(JSON.stringify(boyEntryFixture)) as BoyEntry;
}

// Manifest holding only the boy sheet entry, as the scene receives it.
function manifestWith(entry: BoyEntry): AssetManifest {
  return { version: 1, assets: [entry] } as unknown as AssetManifest;
}

// Fake Phaser scene: anims.create is recorded, generateFrameNumbers returns the frames it was given,
// and add.sprite returns a sprite whose play is a mock.
function makeScene() {
  const sprite = { setOrigin: vi.fn(), setScale: vi.fn(), setDepth: vi.fn(), setInteractive: vi.fn(), play: vi.fn(), once: vi.fn(), on: vi.fn(), off: vi.fn(), removeAllListeners: vi.fn(), destroy: vi.fn() };
  for (const method of ['setOrigin', 'setScale', 'setDepth', 'setInteractive'] as const) {
    sprite[method].mockReturnValue(sprite);
  }
  const scene = {
    add: { sprite: vi.fn(() => sprite) },
    anims: {
      exists: vi.fn(() => false),
      create: vi.fn(),
      generateFrameNumbers: vi.fn((_key: string, cfg: { frames: number[] }) => cfg.frames),
      remove: vi.fn(),
    },
    textures: { exists: vi.fn(() => true) },
  };
  return { scene, sprite };
}

// Fake input layer: only bindCharacter is used by createCharacters.
function makeInput() {
  return { bindCharacter: vi.fn() };
}

// Runs createCharacters with no character specs, so only the boy animation registration is exercised.
function runCreateCharacters(entry: BoyEntry) {
  const { scene } = makeScene();
  const input = makeInput();
  const characters = createCharacters(
    scene as unknown as Phaser.Scene,
    [],
    manifestWith(entry),
    (id) => id,
    input as unknown as Parameters<typeof createCharacters>[4],
  );
  return { scene, characters };
}

describe('boy animations registered from the sheet entry', () => {
  it('Given the boy sheet entry, When createCharacters runs, Then it registers character:boy-sheet/walk-left, walk-right, idle and interact with the entry frames', () => {
    // Given the generateArt entry for the boy sheet
    const entry = freshEntry();

    // When createCharacters runs with the entry
    const { scene, characters } = runCreateCharacters(entry);

    // Then anims.create is called four times, once per listed animation, with the entry's frame list
    expect(scene.anims.create).toHaveBeenCalledTimes(4);
    const created = scene.anims.create.mock.calls.map((call) => call[0] as { key: string; frameRate: number; repeat: number; frames: number[] });
    expect(created.map((c) => c.key)).toEqual([
      `${SHEET_KEY}/walk-left`,
      `${SHEET_KEY}/walk-right`,
      `${SHEET_KEY}/idle`,
      `${SHEET_KEY}/interact`,
    ]);
    for (const animId of BOY_ANIMATION_IDS) {
      const created_ = created.find((c) => c.key === `${SHEET_KEY}/${animId}`);
      expect(created_, `key ${SHEET_KEY}/${animId}`).toBeDefined();
      expect(created_?.frames, `frames for ${animId}`).toEqual(entry.animations[animId]);
      expect(created_?.frameRate, `frameRate for ${animId}`).toBe(6);
      expect(created_?.repeat, `repeat for ${animId}`).toBe(animId === 'idle' ? -1 : 0);
    }
    characters.dispose();
  });

  it('Given the boy sheet entry is missing its idle animation, When createCharacters runs, Then it throws an error that names idle', () => {
    // Given a copy of the entry with the idle key deleted
    const entry = freshEntry();
    delete entry.animations.idle;

    // When createCharacters runs, Then it throws an error naming the missing id
    const { scene } = makeScene();
    expect(() =>
      createCharacters(
        scene as unknown as Phaser.Scene,
        [],
        manifestWith(entry),
        (id) => id,
        makeInput() as unknown as Parameters<typeof createCharacters>[4],
      ),
    ).toThrow(/idle/);
  });
});
