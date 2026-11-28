import { describe, it, expect } from 'vitest';
import { inflateSync } from 'node:zlib';
import { assetSchema, type AssetEntry } from '@game/assets/manifest';
import { ART_SOURCES, type ArtSource } from '../src/art/sources';
import { BOY_SHEET_SOURCE } from '../src/art/boy';
import { EFFECT_SIZES } from '../src/art/lightEffects';
import { generateAssets, mergeManifest } from '../src/lib/generateAssets';
import { alphaGridToRgba, gridToRgba } from '../src/lib/gridToRgba';
import { PALETTE } from '../src/lib/palette';
import { encodePng, readPngSize } from '../src/lib/pngEncode';
import { buildSpriteSheet } from '../src/lib/spriteSheet';

const solidGrid = (width: number, height: number, idx: number): number[][] =>
  Array.from({ length: height }, () => Array.from({ length: width }, () => idx));

// Test helper: decodes the 8-bit RGBA, filter-0 PNG that encodePng writes, returning raw RGBA bytes.
function decodeRgbaPixels(bytes: Uint8Array): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const { width, height } = readPngSize(bytes);
  const idat: Uint8Array[] = [];
  let offset = 8;
  while (offset < bytes.length) {
    const len = view.getUint32(offset, false);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    if (type === 'IDAT') idat.push(bytes.subarray(offset + 8, offset + 8 + len));
    offset += 12 + len;
  }
  const raw = new Uint8Array(inflateSync(Buffer.concat(idat)));
  const stride = width * 4;
  const out = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    out.set(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), y * stride);
  }
  return out;
}

describe('generateAssets', () => {
  // Given four 32x48 frames of palette index 1, the generator packs them into one PNG strip.
  describe('when a source has several frames', () => {
    it('describes a spritesheet entry whose PNG header matches the packed strip', () => {
      const source: ArtSource = {
        id: 'test/strip',
        path: 'test/strip.png',
        frames: Array.from({ length: 4 }, () => solidGrid(32, 48, 1)),
      };

      const { files, entries } = generateAssets([source]);
      const entry = entries[0];

      expect(entry.dimensions).toEqual({ width: 128, height: 48 });
      expect(entry.frames).toEqual({ frameWidth: 32, frameHeight: 48, frameCount: 4 });
      expect(entry.type).toBe('spritesheet');
      expect(assetSchema.safeParse(entry).success).toBe(true);
      expect(readPngSize(files[0].bytes)).toEqual({ width: 128, height: 48 });
    });
  });

  // A single frame needs no sheet metadata, so the entry is a plain image.
  describe('when a source has a single frame', () => {
    it('describes an image entry without frame metadata', () => {
      const source: ArtSource = {
        id: 'test/single',
        path: 'test/single.png',
        frames: [solidGrid(16, 16, 1)],
      };

      const { entries } = generateAssets([source]);

      expect(entries[0].type).toBe('image');
      expect(entries[0].frames).toBeUndefined();
      expect(entries[0].dimensions).toEqual({ width: 16, height: 16 });
    });
  });

  // An alpha texture source renders its AlphaGrid as RGBA and describes it with the grid size.
  describe('when a source carries an alpha texture', () => {
    const alpha = {
      width: 4,
      height: 3,
      alpha: [
        [0, 0, 0, 0],
        [0, 127, 0, 0],
        [0, 0, 0, 0],
      ],
    };

    it('emits an image entry whose dimensions equal the AlphaGrid size', () => {
      // Given an alpha texture source 4x3, When generated, Then the entry is an image with dimensions 4x3
      // and the PNG header is 4x3.
      const source: ArtSource = {
        id: 'test/alpha',
        path: 'worlds/x/effects/t.png',
        alphaTexture: { alpha, color: '#ffffff' },
      };

      const { files, entries } = generateAssets([source], PALETTE);

      expect(entries[0].type).toBe('image');
      expect(entries[0].dimensions).toEqual({ width: 4, height: 3 });
      expect(readPngSize(files[0].bytes)).toEqual({ width: 4, height: 3 });
    });

    it('writes per-pixel alpha from the AlphaGrid and RGB from the colour', () => {
      // Given the same alpha texture, When the PNG is decoded, Then every pixel's alpha equals the grid
      // value and every pixel's RGB equals #ffffff.
      const source: ArtSource = {
        id: 'test/alpha-pixels',
        path: 'worlds/x/effects/t.png',
        alphaTexture: { alpha, color: '#ffffff' },
      };

      const { files } = generateAssets([source], PALETTE);
      const pixels = decodeRgbaPixels(files[0].bytes);

      for (let y = 0; y < alpha.height; y++) {
        for (let x = 0; x < alpha.width; x++) {
          const o = (y * alpha.width + x) * 4;
          expect(pixels[o + 3], `alpha at (${x},${y})`).toBe(alpha.alpha[y][x]);
          expect(pixels[o], `red at (${x},${y})`).toBe(255);
          expect(pixels[o + 1], `green at (${x},${y})`).toBe(255);
          expect(pixels[o + 2], `blue at (${x},${y})`).toBe(255);
        }
      }
    });
  });

  // Sources without an alpha texture keep the existing opaque/palette rendering path.
  describe('when a source is an opaque palette grid', () => {
    it('emits the same PNG bytes as the palette-grid render path', () => {
      // Given an opaque 2x2 palette grid, When generated, Then the PNG bytes equal the bytes of
      // the sprite sheet built from gridToRgba, and the entry stays an image.
      const grid = [
        [0, 1],
        [2, 3],
      ];
      const source: ArtSource = { id: 'test/opaque', path: 'test/opaque.png', frames: [grid] };

      const { files, entries } = generateAssets([source], PALETTE);
      const expected = encodePng(buildSpriteSheet([gridToRgba(grid, PALETTE)]));

      expect(entries[0].type).toBe('image');
      expect(entries[0].dimensions).toEqual({ width: 2, height: 2 });
      expect(Array.from(files[0].bytes)).toEqual(Array.from(expected));
    });
  });

  // A palette index outside the palette must fail loudly instead of producing a corrupt PNG.
  describe('when a grid contains a palette index out of range', () => {
    it('throws an out-of-range error', () => {
      const source: ArtSource = {
        id: 'test/bad',
        path: 'test/bad.png',
        frames: [[[0, 999]]],
      };

      expect(() => generateAssets([source])).toThrow(/out of range/);
    });
  });

  // Duplicate ids would make the manifest ambiguous, so the shipped sources must be unique.
  describe('when the shipped art sources are inspected', () => {
    it('has unique ids across ART_SOURCES', () => {
      const ids = ART_SOURCES.map((source) => source.id);
      expect(new Set(ids).size).toBe(ids.length);
    });
  });
});

describe('boy sheet PNG size', () => {
  // Given the shipped art sources and palette, When generateAssets emits the boy sheet file,
  // Then its PNG header is 13 frames wide and one frame tall.
  it('emits a boy sheet PNG whose width is 13 frame widths and whose height is one frame height', () => {
    const result = generateAssets(ART_SOURCES, PALETTE);
    const sheetFile = result.files.find((file) => file.path === BOY_SHEET_SOURCE.path);

    expect(sheetFile, 'boy sheet file in result.files').toBeDefined();

    // frames is optional on ArtSource (alpha-texture sources omit it); the boy sheet always carries frames.
    expect(BOY_SHEET_SOURCE.frames, 'boy sheet frames').toBeDefined();
    const frame = BOY_SHEET_SOURCE.frames![0];
    const frameWidth = frame[0].length;
    const frameHeight = frame.length;
    const size = readPngSize(sheetFile!.bytes);

    expect(size.width, 'boy sheet PNG width').toBe(13 * frameWidth);
    expect(size.height, 'boy sheet PNG height').toBe(frameHeight);
  });
});

describe('light effect entries', () => {
  const EFFECT_PREFIX = 'worlds/the-boys-room/effects/';
  const EFFECT_FILES = ['glow', 'shaft', 'door-light', 'ambient-tint', 'vignette'];
  // effect:dust is a pre-existing sceneExtras source that also lives under the effects prefix; it is not a light effect.
  const isLightEffect = (e: AssetEntry) => e.path.startsWith(EFFECT_PREFIX) && e.id !== 'effect:dust';
  const KIND_BY_FILE: Record<string, keyof typeof EFFECT_SIZES> = {
    glow: 'glow',
    shaft: 'shaft',
    'door-light': 'doorLight',
    'ambient-tint': 'ambientTint',
    vignette: 'vignette',
  };

  // Given the shipped art sources and palette, When generateAssets runs, Then exactly the five
  // effect textures appear as image entries under worlds/the-boys-room/effects/.
  it('emits one image entry per effect file under worlds/the-boys-room/effects/', () => {
    const result = generateAssets(ART_SOURCES, PALETTE);
    const effectEntries = result.entries.filter(isLightEffect);

    expect(effectEntries.map((e) => e.path).sort()).toEqual(
      EFFECT_FILES.map((f) => `${EFFECT_PREFIX}${f}.png`).sort(),
    );
    for (const entry of effectEntries) {
      expect(entry.type, entry.id).toBe('image');
    }
  });

  // Given each effect entry, When its dimensions are read, Then they equal EFFECT_SIZES for its kind
  // and the encoded PNG header has the same size.
  it('gives each effect entry the dimensions of its EFFECT_SIZES kind', () => {
    const result = generateAssets(ART_SOURCES, PALETTE);

    for (const file of EFFECT_FILES) {
      const entry = result.entries.find((e) => e.path === `${EFFECT_PREFIX}${file}.png`);
      expect(entry, `missing entry for ${file}`).toBeDefined();
      const expected = EFFECT_SIZES[KIND_BY_FILE[file]];
      expect(entry!.dimensions, entry!.id).toEqual({ width: expected.width, height: expected.height });

      const pngFile = result.files.find((f) => f.path === entry!.path);
      expect(pngFile, `missing png for ${file}`).toBeDefined();
      expect(readPngSize(pngFile!.bytes), entry!.id).toEqual({ width: expected.width, height: expected.height });
    }
  });

  // Given the effect sources, When their ids are read, Then each uses the scene:effect-<name> manifest id.
  it('gives each effect entry a scene:effect-<name> manifest id', () => {
    const result = generateAssets(ART_SOURCES, PALETTE);
    const ids = result.entries.filter(isLightEffect).map((e) => e.id);

    expect(ids.sort()).toEqual(EFFECT_FILES.map((f) => `scene:effect-${f}`).sort());
  });
});

describe('mergeManifest', () => {
  const asset = (id: string, width = 8): AssetEntry => ({
    id,
    path: `${id}.png`,
    type: 'image',
    dimensions: { width, height: 8 },
  });

  // Replacing an existing id keeps its position and leaves the neighbours untouched.
  describe('when an incoming entry matches an existing id', () => {
    it('replaces that entry in place and keeps the other entries deep-equal', () => {
      const a = asset('a');
      const b = asset('b');
      const c = asset('c');
      const bChanged = asset('b', 32);
      const manifest = { version: 1, assets: [a, b, c] };

      const result = mergeManifest(manifest, [bChanged]);

      expect(result.assets.map((x) => x.id)).toEqual(['a', 'b', 'c']);
      expect(result.assets[1]).toEqual(bChanged);
      expect(result.assets[0]).toEqual(a);
      expect(result.assets[2]).toEqual(c);
      expect(result.version).toBe(1);
    });
  });

  // Entries that do not match an existing id are new assets and go to the end.
  describe('when an incoming entry has an unknown id', () => {
    it('appends that entry after the existing assets', () => {
      const a = asset('a');
      const b = asset('b');
      const fresh = asset('z');
      const manifest = { version: 1, assets: [a, b] };

      const result = mergeManifest(manifest, [fresh]);

      expect(result.assets.map((x) => x.id)).toEqual(['a', 'b', 'z']);
      expect(result.assets[2]).toEqual(fresh);
    });
  });
});
