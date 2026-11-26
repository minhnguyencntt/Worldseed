import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { CharacterSpec } from '@game/content/schema';
import type { AssetManifest } from '@game/assets/manifest';
import { createCharacters } from '../src/phaser/characters';
import boyEntryFixture from './fixtures/boy-sheet-entry.json';

// Phaser is a browser canvas runtime, so only the constant characters.ts reads is faked.
vi.mock('phaser', () => ({
  default: { Animations: { Events: { ANIMATION_COMPLETE: 'animationcomplete' } } },
}));

// The live sheet key is the fixture entry id (character:boy-sheet), so clips are keyed `${sheetKey}/${animId}`.
const SHEET_KEY = 'character:boy-sheet';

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

// The boy spec: every state points at the sheet entry, so the boy sprite is drawn from the sheet.
const boySpec: CharacterSpec = {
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

// Runs createCharacters with the boy spec on the fake scene and returns the recorded calls.
function runWithBoy(entry: BoyEntry) {
  const { scene, sprite } = makeScene();
  const input = { bindCharacter: vi.fn() };
  const characters = createCharacters(
    scene as unknown as Phaser.Scene,
    [boySpec],
    manifestWith(entry),
    (id) => id,
    input as unknown as Parameters<typeof createCharacters>[4],
  );
  const created = scene.anims.create.mock.calls.map((call) => call[0] as { key: string; repeat: number });
  return { sprite, created, characters };
}

describe('boy idle loop after preload', () => {
  it('Given preload has finished, When the boy sprite is created, Then idle is created with repeat -1 and played on the boy sprite', () => {
    // Given the generateArt entry for the boy sheet
    const entry = freshEntry();

    // When createCharacters creates the boy sprite from the sheet entry
    const { sprite, created, characters } = runWithBoy(entry);

    // Then the <sheetKey>-idle clip is created with repeat -1
    const idle = created.find((c) => c.key === `${SHEET_KEY}-idle`);
    expect(idle, `key ${SHEET_KEY}-idle`).toBeDefined();
    expect(idle?.repeat, `repeat for ${SHEET_KEY}-idle`).toBe(-1);

    // And the boy sprite's last play call is <sheetKey>-idle with repeat -1
    expect(sprite.play.mock.calls.at(-1)?.[0]).toEqual({ key: `${SHEET_KEY}-idle`, repeat: -1 });
    characters.dispose();
  });

  it('Given the same setup, When createCharacters runs, Then walk-left and walk-right loop and interact is created with repeat 0', () => {
    // Given the generateArt entry for the boy sheet
    const entry = freshEntry();

    // When createCharacters creates the boy sprite from the sheet entry
    const { created, characters } = runWithBoy(entry);

    // Then walk-left and walk-right loop (repeat -1) and interact plays once (repeat 0)
    const expectedRepeat: Record<'walk-left' | 'walk-right' | 'interact', number> = { 'walk-left': -1, 'walk-right': -1, interact: 0 };
    for (const animId of ['walk-left', 'walk-right', 'interact'] as const) {
      const clip = created.find((c) => c.key === `${SHEET_KEY}-${animId}`);
      expect(clip, `key ${SHEET_KEY}-${animId}`).toBeDefined();
      expect(clip?.repeat, `repeat for ${SHEET_KEY}-${animId}`).toBe(expectedRepeat[animId]);
    }
    characters.dispose();
  });
});
