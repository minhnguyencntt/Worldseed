import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { CharacterSpec } from '@game/content/schema';
import type { AssetManifest } from '@game/assets/manifest';
import { createCharacters } from '../src/phaser/characters';
import { registerBoyAnimations } from '../src/phaser/boyAnimations';
import { BOY_SHEET_SOURCE } from '../src/art/boy';
import { BOY_CLIPS } from '../scripts/boyClips';
import boyEntryFixture from './fixtures/boy-sheet-entry.json';

// The boy sheet entry as the generator writes it: the fixture's fields, with the clips taken from BOY_CLIPS.
const boySheetEntry = { ...boyEntryFixture, animations: BOY_CLIPS };

// Phaser is a browser canvas runtime, so only the constant characters.ts reads is faked.
vi.mock('phaser', () => ({
  default: { Animations: { Events: { ANIMATION_COMPLETE: 'animationcomplete' } } },
}));

const SHEET_KEY = 'character:boy-sheet';

type BoyEntry = {
  id: string;
  animations: Record<string, unknown>;
  [field: string]: unknown;
};

// Returns a fresh deep copy of the generator-shaped fixture so each test can change its own copy.
function freshEntry(): BoyEntry {
  return JSON.parse(JSON.stringify(boySheetEntry)) as BoyEntry;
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

// Fake Phaser anims manager and sprite: anims.create is recorded, sprite.play is a mock.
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

// Returns the config objects passed to anims.create, in call order.
function createdConfigs(scene: ReturnType<typeof makeScene>['scene']) {
  return scene.anims.create.mock.calls.map((call) => call[0] as { key: string; frames: { key: string; frame: number }[]; frameRate: number; repeat: number });
}

describe('boy clips registered from the sheet entry', () => {
  it('boy sheet entry fixture mirrors the clips the generator writes', () => {
    // Scenario: Given the generator source BOY_SHEET_SOURCE, Then the fixture clips match it exactly.
    expect(boySheetEntry.id).toBe(BOY_SHEET_SOURCE.id);
    expect(BOY_SHEET_SOURCE.animations).toEqual(BOY_CLIPS);
    expect(boySheetEntry.animations).toEqual(BOY_SHEET_SOURCE.animations);
    expect(boySheetEntry.origin).toEqual(BOY_SHEET_SOURCE.origin);
  });

  it('registers walk-left, walk-right, idle and interact under the sheet key with the entry frames', () => {
    // Scenario: Given the boy sheet entry, When registerBoyAnimations runs, Then four anims are created.
    // Given the generator-shaped boy sheet entry and a fake anims manager
    const entry = freshEntry();
    const { scene } = makeScene();

    // When registerBoyAnimations runs with the entry's animations
    registerBoyAnimations(scene.anims as unknown as Phaser.Animations.AnimationManager, SHEET_KEY, entry.animations as Parameters<typeof registerBoyAnimations>[2]);

    // Then anims.create is called four times with the keys <sheetKey>-<name>, in order
    const created = createdConfigs(scene);
    expect(created.map((c) => c.key)).toEqual([
      `${SHEET_KEY}-walk-left`,
      `${SHEET_KEY}-walk-right`,
      `${SHEET_KEY}-idle`,
      `${SHEET_KEY}-interact`,
    ]);

    // And each clip carries the entry's frame indices on the sheet key
    const expectedFrames: Record<string, number[]> = {
      'walk-left': [6, 7, 8, 9],
      'walk-right': [2, 3, 4, 5],
      idle: [0, 1],
      interact: [10, 11, 12],
    };
    for (const name of Object.keys(expectedFrames)) {
      const clip = created.find((c) => c.key === `${SHEET_KEY}-${name}`);
      expect(clip, `anim ${SHEET_KEY}-${name}`).toBeDefined();
      expect(clip?.frames, `frames for ${name}`).toEqual(expectedFrames[name].map((frame) => ({ key: SHEET_KEY, frame })));
    }

    // And walk-left, walk-right and idle loop (repeat -1), while interact plays once (repeat 0)
    for (const name of ['walk-left', 'walk-right', 'idle']) {
      expect(created.find((c) => c.key === `${SHEET_KEY}-${name}`)?.repeat, `repeat for ${name}`).toBe(-1);
    }
    expect(created.find((c) => c.key === `${SHEET_KEY}-interact`)?.repeat, 'repeat for interact').toBe(0);
  });

  it('registers a bare frame-list clip and an object clip with frames to the same frame indices', () => {
    // Scenario: Given a bare frame-list clip and an object clip, When both are registered, Then they match.
    // Given one entry with bare frame lists and one with object clips holding the same indices
    const bare = { 'walk-left': [6, 7, 8, 9], 'walk-right': [2, 3, 4, 5], idle: [0, 1], interact: [10, 11, 12] };
    const objectClips = {
      'walk-left': { frames: [6, 7, 8, 9] },
      'walk-right': { frames: [2, 3, 4, 5] },
      idle: { frames: [0, 1] },
      interact: { frames: [10, 11, 12] },
    };
    const bareScene = makeScene();
    const objectScene = makeScene();

    // When each set is registered
    registerBoyAnimations(bareScene.scene.anims as unknown as Phaser.Animations.AnimationManager, SHEET_KEY, bare);
    registerBoyAnimations(objectScene.scene.anims as unknown as Phaser.Animations.AnimationManager, SHEET_KEY, objectClips);

    // Then both produce the same keys and frame lists
    const framesOf = (scene: ReturnType<typeof makeScene>['scene']) => createdConfigs(scene).map((c) => ({ key: c.key, frames: c.frames }));
    expect(framesOf(objectScene.scene)).toEqual(framesOf(bareScene.scene));
  });

  it('boy idle loops after preload', () => {
    // Scenario: Given the boy sheet entry, When createCharacters runs the preload path, Then the boy's last play call is the looping idle clip.
    // Given the generator-shaped boy sheet entry, the boy spec and a fake sprite
    const entry = freshEntry();
    const { scene, sprite } = makeScene();
    const input = { bindCharacter: vi.fn() };

    // When createCharacters runs with the boy spec
    const characters = createCharacters(
      scene as unknown as Phaser.Scene,
      [boySpec],
      manifestWith(entry),
      (id) => id,
      input as unknown as Parameters<typeof createCharacters>[4],
    );

    // Then the last play call on the boy sprite is the idle clip by its manifest name (it loops, repeat -1, from creation)
    const lastPlay = sprite.play.mock.calls.at(-1)?.[0];
    expect(lastPlay).toBe('idle');
    expect(createdConfigs(scene).find((c) => c.key === 'idle')?.repeat).toBe(-1);
    characters.dispose();
  });

  it('Given the boy sheet entry is missing its idle clip, When registerBoyAnimations runs, Then it throws an error that names idle', () => {
    // Given a copy of the entry with the idle clip deleted
    const entry = freshEntry();
    delete entry.animations.idle;
    const { scene } = makeScene();

    // When registerBoyAnimations runs, Then it throws an error naming the missing clip
    expect(() =>
      registerBoyAnimations(scene.anims as unknown as Phaser.Animations.AnimationManager, SHEET_KEY, entry.animations as Parameters<typeof registerBoyAnimations>[2]),
    ).toThrow(/idle/);
    expect(scene.anims.create).not.toHaveBeenCalled();
  });
});
