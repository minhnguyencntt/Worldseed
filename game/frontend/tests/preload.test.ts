import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPreloader, FALLBACK_KEY, type Preloader } from '../src/phaser/preload';
import type { AssetManifest } from '@game/assets/manifest';
import type { SceneDef } from '@game/state/types';

// Phaser is a browser canvas runtime; createPreloader only needs make.graphics, load and textures.
vi.mock('phaser', () => ({ default: {} }));

const EFFECT_PREFIX = 'worlds/the-boys-room/effects/';

// The committed manifest written by npm run art:generate is the contract; it is read, never hard-coded.
const here = dirname(fileURLToPath(import.meta.url));
const committedManifestPath = resolve(here, '../../public/assets/worlds/the-boys-room/manifest.json');
const committedManifest = JSON.parse(readFileSync(committedManifestPath, 'utf8')) as AssetManifest;

const effectEntries = committedManifest.assets.filter((a) => a.path.startsWith(EFFECT_PREFIX));
const effectIds = effectEntries.map((a) => a.id);

// The committed manifest holds six entries under worlds/the-boys-room/effects/ (effect:dust and five scene:effect-*).
// The ticket text says five; the manifest is the contract, so the count follows the manifest.
const EXPECTED_EFFECT_COUNT = 6;

// A scene with no object or character references, so every image queued comes from the effects loop.
const emptyScene = {
  id: 'bedroom',
  title: 'Bedroom',
  objects: [],
  characters: [],
  dialogue: [],
} as unknown as SceneDef;

// Fake Phaser scene: records every load.image call and exposes the loader and texture surfaces the preloader touches.
const makeScene = () => {
  const g: Record<string, unknown> = {};
  g.fillStyle = vi.fn(() => g);
  g.fillRect = vi.fn(() => g);
  g.generateTexture = vi.fn();
  g.destroy = vi.fn();
  return {
    load: { image: vi.fn(), spritesheet: vi.fn(), on: vi.fn(), off: vi.fn() },
    make: { graphics: vi.fn(() => g) },
    textures: { exists: vi.fn(() => false), remove: vi.fn() },
  };
};

describe('createPreloader effect textures', () => {
  let scene: ReturnType<typeof makeScene>;

  beforeEach(() => {
    scene = makeScene();
  });

  it('reads exactly the six effect entries from the committed manifest', () => {
    // Given the committed manifest from public/assets/worlds/the-boys-room
    // Then the entries under worlds/the-boys-room/effects/ number six
    expect(effectEntries).toHaveLength(EXPECTED_EFFECT_COUNT);
  });

  it('loads each effect texture under its manifest id from the assets prefix', () => {
    // Given the committed manifest and a scene that references no objects
    // When createPreloader runs with a fake loader
    createPreloader(scene as never, emptyScene, committedManifest);

    // Then the image loads whose keys are effect ids are exactly the manifest effect ids
    const effectKeys = scene.load.image.mock.calls.map(([key]) => key).filter((key) => effectIds.includes(key));
    expect(effectKeys.sort()).toEqual([...effectIds].sort());
    expect(effectKeys).toHaveLength(EXPECTED_EFFECT_COUNT);

    // And each one is queued from its manifest path under the assets prefix
    for (const entry of effectEntries) {
      expect(scene.load.image).toHaveBeenCalledWith(entry.id, `assets/${entry.path}`);
    }
  });

  it('resolves a loaded effect id to its own texture key', () => {
    // Given the committed manifest and no load errors
    const preloader: Preloader = createPreloader(scene as never, emptyScene, committedManifest);

    // When resolving the dust effect id
    // Then its own id is returned
    expect(preloader.resolveKey('effect:dust')).toBe('effect:dust');
  });

  it('does not throw when one effect entry is missing from the manifest', () => {
    // Given a copy of the committed manifest with scene:effect-glow removed
    const removedId = 'scene:effect-glow';
    expect(committedManifest.assets.some((a) => a.id === removedId)).toBe(true);
    const manifest = {
      ...committedManifest,
      assets: committedManifest.assets.filter((a) => a.id !== removedId),
    } as AssetManifest;

    // When createPreloader runs with the fake loader
    // Then it does not throw
    let preloader: Preloader | undefined;
    expect(() => {
      preloader = createPreloader(scene as never, emptyScene, manifest);
    }).not.toThrow();

    // And the removed effect resolves to FALLBACK_KEY
    expect(preloader?.resolveKey(removedId)).toBe(FALLBACK_KEY);
  });

  it('queues only the remaining effect entries when one is missing from the manifest', () => {
    // Given a copy of the committed manifest with scene:effect-glow removed
    const removedId = 'scene:effect-glow';
    const manifest = {
      ...committedManifest,
      assets: committedManifest.assets.filter((a) => a.id !== removedId),
    } as AssetManifest;

    // When createPreloader runs with the fake loader
    createPreloader(scene as never, emptyScene, manifest);

    // Then the removed effect is never queued and the other five effect entries still are
    expect(scene.load.image).not.toHaveBeenCalledWith(removedId, expect.anything());
    const effectKeys = scene.load.image.mock.calls.map(([key]) => key).filter((key) => effectIds.includes(key));
    expect(effectKeys).toHaveLength(EXPECTED_EFFECT_COUNT - 1);
  });
});

describe('createPreloader audio entries', () => {
  // The fake loader gets an audio method so the preloader can queue sound files; calls are recorded per key.
  const makeSceneWithAudio = () => {
    const scene = makeScene();
    const load = scene.load as unknown as { audio: ReturnType<typeof vi.fn> };
    load.audio = vi.fn();
    return scene;
  };

  it('loads every sfx and tune entry, missing entry does not throw', () => {
    // Given the committed manifest and its audio:sfx-* entries plus audio:tune-bedroom
    const audioIds = committedManifest.assets
      .filter((a) => a.id.startsWith('audio:sfx-') || a.id === 'audio:tune-bedroom')
      .map((a) => a.id);
    expect(audioIds).toContain('audio:tune-bedroom');

    // When createPreloader runs with the fake loader
    const scene = makeSceneWithAudio();
    createPreloader(scene as never, emptyScene, committedManifest);

    // Then every audio id is passed to load.audio
    const loadedAudioKeys = (scene.load as unknown as { audio: ReturnType<typeof vi.fn> }).audio.mock.calls.map(
      ([key]) => key,
    );
    for (const id of audioIds) {
      expect(loadedAudioKeys).toContain(id);
    }

    // And a manifest without audio:tune-bedroom does not throw
    const manifest = {
      ...committedManifest,
      assets: committedManifest.assets.filter((a) => a.id !== 'audio:tune-bedroom'),
    } as AssetManifest;
    const sceneWithoutTune = makeSceneWithAudio();
    expect(() => createPreloader(sceneWithoutTune as never, emptyScene, manifest)).not.toThrow();
  });

  it('starts no sound when the preloader runs, so the tune is started only by BootScene through startTuneOnce', () => {
    // Given the committed manifest and a fake scene.sound that records every add and play call
    const scene = makeSceneWithAudio();
    const sound = { add: vi.fn(), play: vi.fn(), get: vi.fn() };
    (scene as unknown as { sound: unknown }).sound = sound;

    // When createPreloader runs with the fake loader
    createPreloader(scene as never, emptyScene, committedManifest);

    // Then the preloader adds no sound instance and plays nothing, the tune included
    expect(sound.add).not.toHaveBeenCalled();
    expect(sound.play).not.toHaveBeenCalled();
  });

  it('preload starts no sound', () => {
    // Given the committed manifest, a fake scene and a fake scene.sound with add, play and playAudioSprite spies
    const scene = makeSceneWithAudio();
    const sound = { add: vi.fn(), play: vi.fn(), playAudioSprite: vi.fn(), get: vi.fn() };
    (scene as unknown as { sound: unknown }).sound = sound;

    // When createPreloader runs with the fake loader
    createPreloader(scene as never, emptyScene, committedManifest);

    // Then add, play and playAudioSprite are never called, so no sound starts during preload
    expect(sound.add).not.toHaveBeenCalled();
    expect(sound.play).not.toHaveBeenCalled();
    expect(sound.playAudioSprite).not.toHaveBeenCalled();
  });
});
