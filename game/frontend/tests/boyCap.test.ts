// Unit tests for the cap art module (art/boyCap.ts): named colours, the front logo and the side logo.
// Pure in-memory: the real exports are imported and checked. No file, server or browser is used.

import { describe, it, expect } from 'vitest';
import {
  CAP_COLOR,
  LOGO_INDIGO,
  LOGO_VIOLET,
  LOGO_ORANGE,
  BOY_CAP_COLORS,
  BOY_CAP_ROWS,
  boyCapPixels,
} from '../src/art/boyCap';

type CapPixel = { x: number; y: number; color: string };

function boundingBox(pixels: CapPixel[]): { minX: number; maxX: number; minY: number; maxY: number; width: number; height: number } {
  const xs = pixels.map((p) => p.x);
  const ys = pixels.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return { minX, maxX, minY, maxY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

function minXOf(pixels: CapPixel[], color: string): number {
  return Math.min(...pixels.filter((p) => p.color === color).map((p) => p.x));
}

function maxXOf(pixels: CapPixel[], color: string): number {
  return Math.max(...pixels.filter((p) => p.color === color).map((p) => p.x));
}

describe('boyCap', () => {
  it('exports the named colours', () => {
    expect(CAP_COLOR).toBe('#090A0F');
    expect(LOGO_INDIGO).toBe('#4f46e5');
    expect(LOGO_VIOLET).toBe('#7c5cf6');
    expect(LOGO_ORANGE).toBe('#f0814a');
    expect(BOY_CAP_COLORS.K).toBe(CAP_COLOR);
    expect(BOY_CAP_COLORS.I).toBe(LOGO_INDIGO);
    expect(BOY_CAP_COLORS.V).toBe(LOGO_VIOLET);
    expect(BOY_CAP_COLORS.O).toBe(LOGO_ORANGE);
  });

  it('front cap carries the two-loop logo', () => {
    const pixels = boyCapPixels('front');
    const allowed = new Set([CAP_COLOR, LOGO_INDIGO, LOGO_VIOLET, LOGO_ORANGE]);

    // every cap pixel is one of the four colours
    for (const p of pixels) {
      expect(allowed.has(p.color), `front pixel (${p.x},${p.y}) has unexpected colour ${p.color}`).toBe(true);
    }
    // K pixels use CAP_COLOR
    const kPixels = pixels.filter((p) => p.color === CAP_COLOR);
    expect(kPixels.length).toBeGreaterThan(0);

    // bounding box of all non-K pixels is at least 6 wide and 3 tall
    const logo = pixels.filter((p) => p.color !== CAP_COLOR);
    const box = boundingBox(logo);
    expect(box.width).toBeGreaterThanOrEqual(6);
    expect(box.height).toBeGreaterThanOrEqual(3);

    // left-to-right order: indigo < violet < orange, and indigo ends before orange ends
    const indigoMin = minXOf(pixels, LOGO_INDIGO);
    const violetMin = minXOf(pixels, LOGO_VIOLET);
    const orangeMin = minXOf(pixels, LOGO_ORANGE);
    expect(indigoMin).toBeLessThan(violetMin);
    expect(violetMin).toBeLessThan(orangeMin);
    expect(maxXOf(pixels, LOGO_INDIGO)).toBeLessThan(maxXOf(pixels, LOGO_ORANGE));
  });

  it('side cap carries the logo', () => {
    const pixels = boyCapPixels('side');

    // non-K pixel bounding box is at least 6 wide and 3 tall
    const logo = pixels.filter((p) => p.color !== CAP_COLOR);
    const box = boundingBox(logo);
    expect(box.width).toBeGreaterThanOrEqual(6);
    expect(box.height).toBeGreaterThanOrEqual(3);

    // all three logo colours are present
    const colours = new Set(logo.map((p) => p.color));
    expect(colours.has(LOGO_INDIGO)).toBe(true);
    expect(colours.has(LOGO_VIOLET)).toBe(true);
    expect(colours.has(LOGO_ORANGE)).toBe(true);

    // grid sizes: front rows 14 wide, side rows 12 wide, 7 rows each
    expect(BOY_CAP_ROWS.front).toHaveLength(7);
    for (const row of BOY_CAP_ROWS.front) {
      expect(row).toHaveLength(14);
    }
    expect(BOY_CAP_ROWS.side).toHaveLength(7);
    for (const row of BOY_CAP_ROWS.side) {
      expect(row).toHaveLength(12);
    }
  });
});
