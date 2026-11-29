import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BOY_FIT_PALETTE } from '../scripts/fitSprites';
import { decodePng } from '../src/lib/pngDecode';

// Scenario (REQ-438 / UNIT-901): the owl logo on the near-black cap shows indigo, violet and
// orange in every boy sheet frame and in the 32x32 portrait. Colours are read from
// BOY_FIT_PALETTE, not hard-coded. Vitest runs from game/frontend, so the assets live at ../public.

type RgbaImage = { width: number; height: number; data: Uint8Array };

const ASSETS_ROOT = resolve(process.cwd(), '..', 'public', 'assets');
const MANIFEST_PATH = resolve(ASSETS_ROOT, 'worlds/the-boys-room/manifest.json');
const SHEET_PATH = resolve(ASSETS_ROOT, 'worlds/the-boys-room/characters/boy-sheet.png');

const BOY_PORTRAIT_ID = 'character:boy-portrait';
const FRAME_WIDTH = 32;
const FRAME_COUNT = 13;

// Head skin tone (the face fill in every boy frame). The cap band runs from the topmost opaque
// row down to the first row that contains this colour.
const SKIN_HEX = '#fdd58a';

function paletteColour(hex: string): string {
  const found = BOY_FIT_PALETTE.find((entry) => entry.toLowerCase() === hex.toLowerCase());
  if (found === undefined) throw new Error(`BOY_FIT_PALETTE has no ${hex} entry`);
  return found.toLowerCase();
}

const INDIGO = paletteColour('#4f46e5');
const VIOLET = paletteColour('#7c5cf6');
const ORANGE = paletteColour('#f0814a');
const OUTLINE = paletteColour('#090A0F');

function pixelHex(img: RgbaImage, x: number, y: number): string | null {
  const i = (y * img.width + x) * 4;
  if (img.data[i + 3] === 0) return null;
  const channel = (k: number) => img.data[i + k].toString(16).padStart(2, '0');
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

function countColours(img: RgbaImage, x0: number, x1: number, y0: number, y1: number) {
  const counts = new Map<string, number>();
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const hex = pixelHex(img, x, y);
      if (hex !== null) counts.set(hex, (counts.get(hex) ?? 0) + 1);
    }
  }
  return {
    indigo: counts.get(INDIGO) ?? 0,
    violet: counts.get(VIOLET) ?? 0,
    orange: counts.get(ORANGE) ?? 0,
    outline: counts.get(OUTLINE) ?? 0,
  };
}

function capBand(img: RgbaImage, x0: number, x1: number): { top: number; skin: number } {
  let top = -1;
  let skin = -1;
  for (let y = 0; y < img.height; y++) {
    for (let x = x0; x < x1; x++) {
      const hex = pixelHex(img, x, y);
      if (hex === null) continue;
      if (top < 0) top = y;
      if (skin < 0 && hex === SKIN_HEX) skin = y;
    }
    if (top >= 0 && skin >= 0) break;
  }
  if (top < 0) throw new Error('frame has no opaque pixel');
  if (skin < 0) throw new Error(`frame has no ${SKIN_HEX} skin row`);
  return { top, skin };
}

function findPortraitPath(node: unknown): string | undefined {
  if (Array.isArray(node)) {
    for (const item of node) {
      const hit = findPortraitPath(item);
      if (hit !== undefined) return hit;
    }
    return undefined;
  }
  if (node !== null && typeof node === 'object') {
    const record = node as Record<string, unknown>;
    if (record.id === BOY_PORTRAIT_ID && typeof record.path === 'string') return record.path;
    for (const value of Object.values(record)) {
      const hit = findPortraitPath(value);
      if (hit !== undefined) return hit;
    }
  }
  return undefined;
}

const sheet = decodePng(new Uint8Array(readFileSync(SHEET_PATH))) as RgbaImage;
const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as unknown;
const portraitRelPath = findPortraitPath(manifest);
const portrait =
  portraitRelPath === undefined
    ? undefined
    : (decodePng(new Uint8Array(readFileSync(resolve(ASSETS_ROOT, portraitRelPath)))) as RgbaImage);

describe('owl logo cap colours (REQ-438, UNIT-901)', () => {
  it('cap rows of every frame show the logo run', () => {
    expect(sheet.width).toBe(FRAME_WIDTH * FRAME_COUNT);
    for (let frame = 0; frame < FRAME_COUNT; frame++) {
      const x0 = frame * FRAME_WIDTH;
      const x1 = x0 + FRAME_WIDTH;
      const { top, skin } = capBand(sheet, x0, x1);
      const counts = countColours(sheet, x0, x1, top, skin);
      expect(counts.indigo, `frame ${frame} indigo ${INDIGO} in cap rows`).toBeGreaterThanOrEqual(1);
      expect(counts.violet, `frame ${frame} violet ${VIOLET} in cap rows`).toBeGreaterThanOrEqual(1);
      expect(counts.orange, `frame ${frame} orange ${ORANGE} in cap rows`).toBeGreaterThanOrEqual(2);
    }
  });

  it('portrait keeps cap palette', () => {
    expect(portraitRelPath, `manifest has no ${BOY_PORTRAIT_ID} entry`).toBeDefined();
    expect(portrait).toBeDefined();
    const img = portrait as RgbaImage;
    expect(img.width).toBe(32);
    expect(img.height).toBe(32);
    const counts = countColours(img, 0, img.width, 0, img.height);
    expect(counts.outline, `portrait ${OUTLINE} cap pixels`).toBeGreaterThanOrEqual(1);
    expect(counts.indigo, `portrait ${INDIGO} pixels`).toBeGreaterThanOrEqual(1);
    expect(counts.violet, `portrait ${VIOLET} pixels`).toBeGreaterThanOrEqual(1);
    expect(counts.orange, `portrait ${ORANGE} pixels`).toBeGreaterThanOrEqual(2);
  });
});
