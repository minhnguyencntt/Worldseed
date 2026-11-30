import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ITEM_ICON_SIZE, ITEM_SOURCES } from '../src/art/itemIcons';
import { ART_SOURCES } from '../src/art/sources';
import { rampIndex } from '../src/art/draw';
import { gridToRgba, type RgbaImage } from '../src/lib/gridToRgba';
import { PALETTE } from '../src/lib/palette';
import { decodePng, alphaAt as pngAlphaAt } from './helpers/decodePng';

const ITEM_SIZE = ITEM_ICON_SIZE;
const OUTLINE = rampIndex('hoodie', 0);

function sourceById(id: string) {
  const source = ITEM_SOURCES.find((s) => s.id === id);
  if (!source) throw new Error(`missing item source ${id}`);
  return source;
}

function alphaAt(img: RgbaImage, x: number, y: number): number {
  return img.data[(y * img.width + x) * 4 + 3];
}

function rgbAt(img: RgbaImage, x: number, y: number): string {
  const o = (y * img.width + x) * 4;
  return `${img.data[o]},${img.data[o + 1]},${img.data[o + 2]}`;
}

function hexToRgb(hex: string): string {
  return `${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)}`;
}

describe('item icon sources', () => {
  it('has five unique item/ ids', () => {
    const ids = ITEM_SOURCES.map((s) => s.id);
    expect(ids).toEqual([
      'item/note',
      'item/book',
      'item/coin',
      'item/flashlight',
      'item/photo',
    ]);
    expect(new Set(ids).size).toBe(5);
  });

  it.each(ITEM_SOURCES.map((s) => s.id))(
    'renders %s at ITEM_ICON_SIZE with transparent corners, a 1 px outline and at least three opaque shades',
    (id) => {
      const source = sourceById(id);
      expect(source.frames.length).toBe(1);

      const img = gridToRgba(source.frames[0], PALETTE);
      expect(img.width).toBe(ITEM_ICON_SIZE);
      expect(img.height).toBe(ITEM_ICON_SIZE);

      const last = ITEM_ICON_SIZE - 1;
      for (const [x, y] of [
        [0, 0],
        [last, 0],
        [0, last],
        [last, last],
      ]) {
        expect(alphaAt(img, x, y), `${id} corner (${x},${y}) alpha`).toBe(0);
      }

      const outlineRgb = hexToRgb(PALETTE[OUTLINE]);
      for (let y = 0; y < ITEM_ICON_SIZE; y++) {
        for (let x = 0; x < ITEM_ICON_SIZE; x++) {
          const onBorder = x === 0 || y === 0 || x === last || y === last;
          const isCorner = (x === 0 || x === last) && (y === 0 || y === last);
          if (!onBorder || isCorner) continue;
          expect(alphaAt(img, x, y), `${id} border (${x},${y}) alpha`).toBe(255);
          expect(rgbAt(img, x, y), `${id} border (${x},${y}) outline colour`).toBe(outlineRgb);
        }
      }

      const opaqueShades = new Set<string>();
      for (let y = 0; y < ITEM_ICON_SIZE; y++) {
        for (let x = 0; x < ITEM_ICON_SIZE; x++) {
          if (alphaAt(img, x, y) === 255) opaqueShades.add(rgbAt(img, x, y));
        }
      }
      expect(opaqueShades.size, `${id} distinct opaque colours`).toBeGreaterThanOrEqual(3);
    },
  );

  it.each(ITEM_SOURCES.map((s) => s.id))(
    'uses only integer palette indices inside PALETTE for %s',
    (id) => {
      for (const idx of sourceById(id).frames[0].flat()) {
        expect(Number.isInteger(idx)).toBe(true);
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThan(PALETTE.length);
      }
    },
  );

  it.each(ITEM_SOURCES.map((s) => s.id))(
    'converts %s to RGBA with PALETTE without throwing',
    (id) => {
      expect(() => gridToRgba(sourceById(id).frames[0], PALETTE)).not.toThrow();
    },
  );

  it.each(ITEM_SOURCES.map((s) => s.id))(
    'is included in ART_SOURCES as %s',
    (id) => {
      expect(ART_SOURCES.map((s) => s.id)).toContain(id);
    },
  );

  it('is included in ART_SOURCES', () => {
    const artIds = ART_SOURCES.map((s) => s.id);
    for (const source of ITEM_SOURCES) {
      expect(artIds).toContain(source.id);
    }
  });
});

describe('fitted old-key icon', () => {
  it('is 16x16 with 40-110 opaque pixels and transparent corners', () => {
    const file = resolve(process.cwd(), '../public/assets/worlds/the-boys-room/items/old-key.png');
    expect(existsSync(file)).toBe(true);
    const png = decodePng(new Uint8Array(readFileSync(file)));
    expect(png.width).toBe(16);
    expect(png.height).toBe(16);
    let opaque = 0;
    for (let i = 3; i < png.data.length; i += 4) {
      if (png.data[i]! > 0) opaque++;
    }
    expect(opaque).toBeGreaterThanOrEqual(40);
    expect(opaque).toBeLessThanOrEqual(110);
    for (const [x, y] of [
      [0, 0],
      [15, 0],
      [0, 15],
      [15, 15],
    ]) {
      expect(pngAlphaAt(png, x, y), `corner (${x},${y})`).toBe(0);
    }
  });
});
