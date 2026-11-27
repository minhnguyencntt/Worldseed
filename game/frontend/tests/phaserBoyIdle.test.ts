import { afterEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { CharacterSpec } from '@game/content/schema';
import type { AssetManifest } from '@game/assets/manifest';
import { resolveCharacterAnimation } from '@game/engine/characterAnimation';
import { createCharacters, type Characters } from '../src/phaser/characters';
import { setInteractHold } from '../src/phaser/boySprites';
import boyEntryFixture from './fixtures/boy-sheet-entry.json';

// Phaser is a browser canvas runtime, so only the constant characters.ts reads is faked.
vi.mock('phaser', () => ({
  default: { Animations: { Events: { ANIMATION_COMPLETE: 'animationcomplete' } } },
}));

// The live sheet key is the fixture entry id (character:boy-sheet). Clips are registered under their
// bare manifest names (idle, walk-left, walk-right, interact), as characters.ts does.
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

// Characters built by the interact tests; disposed after each so the module-level interact hold is cleared.
const interactCharacters: Characters[] = [];

afterEach(() => {
  for (const characters of interactCharacters.splice(0)) characters.dispose();
  setInteractHold(false);
});

// Returns the completion listener the interact start registered for the interact clip's complete event.
function interactCompletion(sprite: { once: ReturnType<typeof vi.fn> }): () => void {
  const entry = sprite.once.mock.calls.find(([event]) => event === 'animationcomplete-interact');
  if (!entry) throw new Error("no 'animationcomplete-interact' listener was registered on the boy sprite");
  return entry[1] as () => void;
}

describe('boy idle waits for interact', () => {
  it('resolveCharacterAnimation interact then idle: returns interact while interacting and idle after the interact completion callback', () => {
    // Given the boy is interacting, the resolver picks the interact clip
    expect(resolveCharacterAnimation({ walking: false, interacting: true }, 'right')).toBe('interact');
    // And given a real boy sprite that starts interact, the interact completion callback runs
    const { sprite, characters } = runWithBoy(freshEntry());
    interactCharacters.push(characters);
    characters.interactThenIdle();
    interactCompletion(sprite)();
    // Then with interacting false the resolver picks idle
    expect(resolveCharacterAnimation({ walking: false, interacting: false }, 'right')).toBe('idle');
  });

  it('idle blocked during interact: an idle play request is held while the interact hold is set and allowed after completion', () => {
    // Given a real boy sprite with its start-up idle play cleared
    const { sprite, characters } = runWithBoy(freshEntry());
    interactCharacters.push(characters);
    sprite.play.mockClear();
    // When interact starts, the hold is set
    characters.interactThenIdle();
    expect(sprite.play).toHaveBeenCalledWith('interact', true);
    sprite.play.mockClear();
    // And an idle request arrives while interact plays
    characters.play('boy', 'idle');
    // Then the sprite is not asked to play idle
    expect(sprite.play).not.toHaveBeenCalled();
    // When the interact completion callback runs
    interactCompletion(sprite)();
    // Then idle is played exactly once, with the boy sheet loop flag
    expect(sprite.play).toHaveBeenCalledWith('idle', true);
    expect(sprite.play).toHaveBeenCalledTimes(1);
  });
});

describe('boy idle loop after preload', () => {
  it('Given preload has finished, When the boy sprite is created, Then idle is created with repeat -1 and played on the boy sprite', () => {
    // Given the generateArt entry for the boy sheet
    const entry = freshEntry();

    // When createCharacters creates the boy sprite from the sheet entry
    const { sprite, created, characters } = runWithBoy(entry);

    // Then the idle clip is created with repeat -1
    const idle = created.find((c) => c.key === 'idle');
    expect(idle, 'key idle').toBeDefined();
    expect(idle?.repeat, 'repeat for idle').toBe(-1);

    // And the boy sprite's last play call is the idle clip by its manifest name
    expect(sprite.play.mock.calls.at(-1)?.[0]).toBe('idle');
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
      const clip = created.find((c) => c.key === animId);
      expect(clip, `key ${animId}`).toBeDefined();
      expect(clip?.repeat, `repeat for ${animId}`).toBe(expectedRepeat[animId]);
    }
    characters.dispose();
  });
});
