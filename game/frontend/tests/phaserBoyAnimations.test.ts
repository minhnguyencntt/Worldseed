import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { AssetManifest } from '@game/assets/manifest';
import type { CharacterSpec } from '@game/content/schema';
import { createCharacters } from '../src/phaser/characters';
import type { InputLayer } from '../src/phaser/input';

// Phaser is a browser canvas runtime. Only its animation event constant is read at call time,
// so the module is replaced with that constant and the managers are typed doubles below.
vi.mock('phaser', () => ({
  default: { Animations: { Events: { ANIMATION_COMPLETE: 'animationcomplete' } } },
}));

// Fake managers typed with the Phaser types: only the members createCharacters reads are faked.
type FakeTextures = Pick<Phaser.Textures.TextureManager, 'on' | 'exists'>;
type FakeAnims = Pick<Phaser.Animations.AnimationManager, 'create' | 'exists'>;

const BOY_SHEET = 'character:boy-sheet';
const BOY_KEYS = ['walk-left', 'walk-right', 'idle', 'interact'];

// The boy sheet entry as the manifest carries it (frame lists match tests/fixtures/boySheetEntry.json).
const manifest = {
  version: 1,
  assets: [
    {
      id: BOY_SHEET,
      path: 'worlds/the-boys-room/characters/boy-sheet.png',
      type: 'spritesheet',
      frames: { frameWidth: 32, frameHeight: 48, frameCount: 13 },
      animations: {
        'walk-left': { frames: [6, 7, 8, 9], frameRate: 10, repeat: -1 },
        'walk-right': { frames: [2, 3, 4, 5], frameRate: 10, repeat: -1 },
        idle: { frames: [0, 1], frameRate: 4, repeat: -1 },
        interact: { frames: [10, 11, 12], frameRate: 8, repeat: 0 },
      },
      origin: { x: 0.5, y: 1 },
    },
  ],
} as unknown as AssetManifest;

const boy: CharacterSpec = {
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

interface FakeSprite {
  setOrigin: ReturnType<typeof vi.fn>;
  setScale: ReturnType<typeof vi.fn>;
  setDepth: ReturnType<typeof vi.fn>;
  setInteractive: ReturnType<typeof vi.fn>;
  play: ReturnType<typeof vi.fn>;
  once: ReturnType<typeof vi.fn>;
  removeAllListeners: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
}

// Builds a sprite double whose chainable setters return the same sprite, as Phaser does.
function makeSprite(): FakeSprite {
  const sprite: FakeSprite = {
    setOrigin: vi.fn(() => sprite),
    setScale: vi.fn(() => sprite),
    setDepth: vi.fn(() => sprite),
    setInteractive: vi.fn(() => sprite),
    play: vi.fn(() => sprite),
    once: vi.fn(() => sprite),
    removeAllListeners: vi.fn(() => sprite),
    destroy: vi.fn(),
  };
  return sprite;
}

// Texture manager double. `added` decides what exists() reports; the addtexture listener is kept
// so the test can fire the event the way Phaser's texture manager does.
function makeTextures(initiallyAdded: boolean) {
  const state = { added: initiallyAdded, listener: undefined as ((key: string) => void) | undefined };
  const textures: FakeTextures = {
    on: vi.fn((event: string, fn: (key: string) => void) => {
      if (event === 'addtexture') state.listener = fn;
      return textures;
    }),
    exists: vi.fn((key: string) => key === BOY_SHEET && state.added),
  } as unknown as FakeTextures;
  return { textures, state };
}

// Animation manager double that records each created key and reports the recorded keys from exists().
function makeAnims() {
  const created = new Set<string>();
  const anims: FakeAnims = {
    create: vi.fn((config: Phaser.Types.Animations.Animation) => {
      if (config.key) created.add(config.key);
      return undefined;
    }),
    exists: vi.fn((key: string) => created.has(key)),
  } as unknown as FakeAnims;
  return { anims };
}

// Scene double: the textures and anims members are the typed doubles above; add.sprite returns a sprite double.
function makeScene(textures: FakeTextures, anims: FakeAnims) {
  const sprite = makeSprite();
  const scene = {
    textures,
    anims: { ...anims, remove: vi.fn(), generateFrameNumbers: vi.fn(() => []) },
    add: { sprite: vi.fn(() => sprite) },
  };
  return { scene: scene as unknown as Phaser.Scene, sprite };
}

const input = { bindCharacter: vi.fn() } as unknown as InputLayer;
const resolveKey = (id: string): string => id;

describe('boy animation ordering', () => {
  it('creates no boy animation before the character:boy-sheet add event', () => {
    // Given the texture manager has not added character:boy-sheet
    const { textures } = makeTextures(false);
    const { anims } = makeAnims();
    const { scene } = makeScene(textures, anims);

    // When the characters are created
    createCharacters(scene, [boy], manifest, resolveKey, input);

    // Then zero boy animations exist
    expect(anims.create).toHaveBeenCalledTimes(0);
  });

  it('creates all four boy animations after the character:boy-sheet add event', () => {
    // Given the texture manager has not added character:boy-sheet when the characters are created
    const { textures, state } = makeTextures(false);
    const { anims } = makeAnims();
    const { scene } = makeScene(textures, anims);
    createCharacters(scene, [boy], manifest, resolveKey, input);
    expect(anims.create).toHaveBeenCalledTimes(0);

    // When Phaser reports the boy sheet texture as added
    state.added = true;
    expect(state.listener, 'addtexture listener registered on the texture manager').toBeDefined();
    state.listener!(BOY_SHEET);

    // Then all four boy animations are created, keyed by their manifest names
    expect(anims.create).toHaveBeenCalledTimes(4);
    const keys = vi.mocked(anims.create).mock.calls.map((call) => (call[0] as Phaser.Types.Animations.Animation).key);
    expect(keys).toEqual(BOY_KEYS);
  });
});
