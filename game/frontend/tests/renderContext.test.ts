import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSceneBuild } from '../src/phaser/buildScene';
import { createPreloader, FALLBACK_KEY } from '../src/phaser/preload';
import { ROOM_OBJECT_SIZES } from '../src/layout/roomLayout';
import { BACKGROUND_DEPTH } from '../src/layout/roomDepth';
import { manifest, scene, sceneSpec } from '../src/runtime/content';

vi.mock('phaser', () => {
  const chain = () => {
    const obj: Record<string, unknown> = {
      width: 32,
      height: 32,
      depth: 0,
      input: { cursor: '' },
    };
    const self = () => obj;
    obj.setOrigin = vi.fn(self);
    obj.setScale = vi.fn(self);
    obj.setAlpha = vi.fn(self);
    obj.setVisible = vi.fn(self);
    obj.setDepth = vi.fn((d: number) => {
      obj.depth = d;
      return obj;
    });
    obj.setDisplaySize = vi.fn(self);
    obj.setBlendMode = vi.fn(self);
    obj.setInteractive = vi.fn(self);
    obj.setTint = vi.fn(self);
    obj.clearTint = vi.fn(self);
    obj.on = vi.fn(self);
    obj.getBounds = vi.fn(() => ({ x: 0, y: 0, width: 32, height: 32 }));
    obj.destroy = vi.fn();
    return obj;
  };
  return {
    default: {
      Geom: {
        Rectangle: class {
          constructor(
            public x: number,
            public y: number,
            public width: number,
            public height: number,
          ) {}
          static Contains = () => true;
        },
      },
      Input: { Events: { POINTER_OVER: 'pointerover', POINTER_OUT: 'pointerout', POINTER_DOWN: 'pointerdown' } },
      Scene: class {},
      // Used only when createSprite builds images in this test's stub scene.
      __chain: chain,
    },
  };
});

const CHANGED_IDS = [
  'item/old-key',
  'item/dragons-book',
  'item-picture:dragons-book',
  'objects/bed',
  'objects/lamp',
  'objects/plant',
  'objects/window',
] as const;

function makeGraphics() {
  const g: Record<string, unknown> = {};
  g.fillStyle = vi.fn(() => g);
  g.fillRect = vi.fn(() => g);
  g.generateTexture = vi.fn();
  g.destroy = vi.fn();
  return g;
}

describe('createPhaserRenderContext bedroom objects', () => {
  let image: ReturnType<typeof vi.fn>;
  let texturesExists: ReturnType<typeof vi.fn>;
  let sceneStub: {
    add: { image: ReturnType<typeof vi.fn>; particles: ReturnType<typeof vi.fn>; text: ReturnType<typeof vi.fn> };
    textures: { exists: ReturnType<typeof vi.fn> };
    scale: { width: number; height: number };
    cameras: { main: { fadeIn: ReturnType<typeof vi.fn> } };
    make: { graphics: ReturnType<typeof vi.fn> };
    load: {
      image: ReturnType<typeof vi.fn>;
      spritesheet: ReturnType<typeof vi.fn>;
      audio: ReturnType<typeof vi.fn>;
      on: ReturnType<typeof vi.fn>;
      off: ReturnType<typeof vi.fn>;
    };
  };

  beforeEach(() => {
    image = vi.fn(() => {
      const obj: Record<string, unknown> = { width: 32, height: 32, depth: 0, input: { cursor: '' } };
      const self = () => obj;
      obj.setOrigin = vi.fn(self);
      obj.setScale = vi.fn(self);
      obj.setAlpha = vi.fn(self);
      obj.setVisible = vi.fn(self);
      obj.setDepth = vi.fn((d: number) => {
        obj.depth = d;
        return obj;
      });
      obj.setDisplaySize = vi.fn(self);
      obj.setBlendMode = vi.fn(self);
      obj.setInteractive = vi.fn(self);
      obj.setTint = vi.fn(self);
      obj.clearTint = vi.fn(self);
      obj.on = vi.fn(self);
      obj.getBounds = vi.fn(() => ({ x: 0, y: 0, width: 32, height: 32 }));
      obj.destroy = vi.fn();
      return obj;
    });
    const loaded = new Set(manifest.assets.map((a) => a.id));
    texturesExists = vi.fn((key: string) => loaded.has(key));
    const textObj: Record<string, unknown> = {};
    const textSelf = () => textObj;
    textObj.setDepth = vi.fn(textSelf);
    textObj.setVisible = vi.fn(textSelf);
    textObj.destroy = vi.fn();
    sceneStub = {
      add: {
        image,
        particles: vi.fn(() => {
          const p: Record<string, unknown> = {};
          const self = () => p;
          p.setDepth = vi.fn(self);
          p.setAlpha = vi.fn(self);
          p.destroy = vi.fn();
          return p;
        }),
        text: vi.fn(() => textObj),
      },
      textures: { exists: texturesExists },
      scale: { width: 480, height: 270 },
      cameras: { main: { fadeIn: vi.fn() } },
      make: { graphics: vi.fn(() => makeGraphics()) },
      load: {
        image: vi.fn(),
        spritesheet: vi.fn(),
        audio: vi.fn(),
        on: vi.fn(),
        off: vi.fn(),
      },
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates an image per ROOM_OBJECT_SIZES object with a loaded non-fallback texture', () => {
    const resolveKey = (id: string) => {
      const entry = manifest.assets.find((a) => a.id === id);
      return entry ? entry.id : FALLBACK_KEY;
    };

    createSceneBuild(sceneStub as never, resolveKey, scene, sceneSpec);

    const objectKeys = Object.keys(ROOM_OBJECT_SIZES);
    expect(objectKeys).toHaveLength(15);

    for (const assetId of objectKeys) {
      const calls = image.mock.calls.filter((call) => call[2] === assetId);
      expect(calls.length, `image for ${assetId}`).toBeGreaterThanOrEqual(1);
      expect(assetId).not.toBe(FALLBACK_KEY);
      expect(manifest.assets.some((a) => a.id === assetId), `${assetId} in manifest`).toBe(true);
      expect(texturesExists(assetId), `${assetId} texture loaded`).toBe(true);
    }

    const bgCalls = image.mock.calls.filter((call) => call[2] === 'room/background');
    expect(bgCalls.length).toBeGreaterThanOrEqual(1);
    const bgImage = image.mock.results[image.mock.calls.findIndex((c) => c[2] === 'room/background')]?.value as {
      depth: number;
    };
    expect(bgImage.depth).toBe(BACKGROUND_DEPTH);
  });

  it('resolveKey and createPreloader keep the changed manifest ids off the fallback', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const preloader = createPreloader(sceneStub as never, scene, manifest);
    for (const id of CHANGED_IDS) {
      expect(manifest.assets.some((a) => a.id === id), id).toBe(true);
      expect(preloader.resolveKey(id)).toBe(id);
      expect(preloader.resolveKey(id)).not.toBe(FALLBACK_KEY);
    }
    warn.mockRestore();
  });
});
