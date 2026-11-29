import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng, type DecodedPng } from '../src/lib/pngDecode';
import { parseManifest } from '../../src/assets/manifest';

// Committed boy assets (REQ-439 / UNIT-902). Vitest runs from game/frontend, so the public assets are one level up.
const CHARACTERS_DIR = resolve(process.cwd(), '..', 'public/assets/worlds/the-boys-room/characters');
const SHEET_PATH = resolve(CHARACTERS_DIR, 'boy-sheet.png');
const PORTRAIT_PATH = resolve(CHARACTERS_DIR, 'boy-portrait.png');
const MANIFEST_PATH = resolve(process.cwd(), '..', 'public/assets/worlds/the-boys-room/manifest.json');

const FRAME_W = 32;
const FRAME_H = 48;
const FRAME_COUNT = 13;
const SHEET_W = FRAME_W * FRAME_COUNT;
const LUMINANCE_LIMIT = 200;

const sheet: DecodedPng = decodePng(new Uint8Array(readFileSync(SHEET_PATH)));
const portrait: DecodedPng = decodePng(new Uint8Array(readFileSync(PORTRAIT_PATH)));

// Alpha of the sheet pixel at frame-local (x, y) for frame f.
function alphaOf(f: number, x: number, y: number): number {
  return sheet.data[(y * sheet.width + f * FRAME_W + x) * 4 + 3];
}

// RGBA of the sheet pixel at frame-local (x, y) for frame f.
function rgbaAt(f: number, x: number, y: number): [number, number, number, number] {
  const i = (y * sheet.width + f * FRAME_W + x) * 4;
  return [sheet.data[i], sheet.data[i + 1], sheet.data[i + 2], sheet.data[i + 3]];
}

// Alpha, RGB and luminance helpers over a decoded image (sheet or portrait).
function alphaIn(img: DecodedPng, x: number, y: number): number {
  return img.data[(y * img.width + x) * 4 + 3];
}

function luminanceIn(img: DecodedPng, x: number, y: number): number {
  const i = (y * img.width + x) * 4;
  return 0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2];
}

// Whole-image check: an opaque light pixel whose four neighbours are all transparent (or off-image).
function findIsolatedLightPixel(img: DecodedPng): string | undefined {
  const opaque = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < img.width && y < img.height && alphaIn(img, x, y) !== 0;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (!opaque(x, y)) continue;
      if (luminanceIn(img, x, y) <= LUMINANCE_LIMIT) continue;
      const hasOpaqueNeighbour =
        opaque(x - 1, y) || opaque(x + 1, y) || opaque(x, y - 1) || opaque(x, y + 1);
      if (!hasOpaqueNeighbour) return `(${x},${y})`;
    }
  }
  return undefined;
}

describe('boy sheet is clean and keeps its layout (REQ-439)', () => {
  it('sheet layout: the sheet is 416x48 with 13 frames whose four corner pixels are transparent', () => {
    expect(sheet.width).toBe(SHEET_W);
    expect(sheet.height).toBe(FRAME_H);
    for (let f = 0; f < FRAME_COUNT; f++) {
      expect(alphaOf(f, 0, 0), `frame ${f} top-left`).toBe(0);
      expect(alphaOf(f, FRAME_W - 1, 0), `frame ${f} top-right`).toBe(0);
      expect(alphaOf(f, 0, FRAME_H - 1), `frame ${f} bottom-left`).toBe(0);
      expect(alphaOf(f, FRAME_W - 1, FRAME_H - 1), `frame ${f} bottom-right`).toBe(0);
    }
  });

  it('binary alpha: every pixel of the sheet and the portrait has alpha 0 or 255', () => {
    for (const [name, img] of [
      ['sheet', sheet],
      ['portrait', portrait],
    ] as const) {
      for (let i = 3; i < img.data.length; i += 4) {
        const a = img.data[i];
        if (a !== 0 && a !== 255) {
          throw new Error(`${name} pixel ${(i - 3) / 4} has alpha ${a}, expected 0 or 255`);
        }
      }
    }
  });

  it('no isolated light pixels: no opaque light pixel lacks an opaque 4-neighbour on the sheet or the portrait', () => {
    expect(findIsolatedLightPixel(sheet), 'sheet isolated light pixel').toBeUndefined();
    expect(findIsolatedLightPixel(portrait), 'portrait isolated light pixel').toBeUndefined();
  });

  it('walk-left mirrors walk-right: frames 6-9 are the horizontal mirrors of frames 2-5', () => {
    for (let i = 0; i < 4; i++) {
      const src = 2 + i;
      const dst = 6 + i;
      for (let y = 0; y < FRAME_H; y++) {
        for (let x = 0; x < FRAME_W; x++) {
          expect(rgbaAt(dst, x, y), `frame ${dst} (${x},${y}) mirrors frame ${src}`).toEqual(
            rgbaAt(src, FRAME_W - 1 - x, y),
          );
        }
      }
    }
  });

  it('manifest entry: character:boy-sheet keeps frame 32x48, 13 frames and the idle, walk-left, walk-right and interact clips with their timings', () => {
    const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as unknown;
    const result = parseManifest(manifest);
    expect(result.ok, result.ok ? '' : JSON.stringify(result.errors)).toBe(true);
    if (!result.ok) return;

    const entry = result.data.assets.find((asset) => asset.id === 'character:boy-sheet');
    expect(entry, 'character:boy-sheet is in the manifest').toBeDefined();
    if (!entry) return;

    expect(entry.frames?.frameWidth).toBe(FRAME_W);
    expect(entry.frames?.frameHeight).toBe(FRAME_H);
    expect(entry.frames?.frameCount).toBe(FRAME_COUNT);

    const animations = entry.animations ?? {};
    expect(Object.keys(animations).sort()).toEqual(['idle', 'interact', 'walk-left', 'walk-right']);
    expect(animations.idle).toMatchObject({ frames: [0, 1], frameRate: 4, repeat: -1 });
    expect(animations['walk-left']).toMatchObject({ frames: [6, 7, 8, 9], frameRate: 10, repeat: -1 });
    expect(animations['walk-right']).toMatchObject({ frames: [2, 3, 4, 5], frameRate: 10, repeat: -1 });
    expect(animations.interact).toMatchObject({ frames: [10, 11, 12], frameRate: 8, repeat: 0 });
  });
});
