import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng, type DecodedPng } from '../src/lib/pngDecode';
import { PALETTE } from '../src/lib/palette';

// Committed boy sheet (manifest id character:boy-sheet): a 13-cell horizontal strip of 32x48 frames.
// Vitest runs from game/frontend (see the unit's run command), so the sheet is one level up in game/public.
const SHEET_PATH = resolve(
  process.cwd(),
  '..',
  'public/assets/worlds/the-boys-room/characters/boy-sheet.png',
);
const FRAME_W = 32;
const FRAME_H = 48;
const FRAME_COUNT = 13;

const sheet: DecodedPng = decodePng(new Uint8Array(readFileSync(SHEET_PATH)));

const PALETTE_SET = new Set(PALETTE.map((hex) => hex.toLowerCase()));
const CAP_COLOURS = ['#4f46e5', '#7c5cf6', '#f0814a', '#090a0f'];

// Alpha of the sheet pixel at frame-local (x, y) for frame f.
function alphaOf(f: number, x: number, y: number): number {
  return sheet.data[(y * sheet.width + f * FRAME_W + x) * 4 + 3];
}

// RGBA of the sheet pixel at frame-local (x, y) for frame f.
function rgbaOf(f: number, x: number, y: number): [number, number, number, number] {
  const i = (y * sheet.width + f * FRAME_W + x) * 4;
  return [sheet.data[i], sheet.data[i + 1], sheet.data[i + 2], sheet.data[i + 3]];
}

function hexOf(f: number, x: number, y: number): string {
  const [r, g, b] = rgbaOf(f, x, y);
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

// Widest opaque horizontal span (rightmost minus leftmost opaque x, inclusive) over a row range.
function widestOpaqueSpan(f: number, rowFrom: number, rowTo: number): number {
  let widest = 0;
  for (let y = rowFrom; y <= rowTo; y++) {
    let left = -1;
    let right = -1;
    for (let x = 0; x < FRAME_W; x++) {
      if (alphaOf(f, x, y) !== 0) {
        if (left < 0) left = x;
        right = x;
      }
    }
    if (left >= 0) widest = Math.max(widest, right - left + 1);
  }
  return widest;
}

// First row of a frame that contains any opaque pixel.
function firstOpaqueRow(f: number): number {
  for (let y = 0; y < FRAME_H; y++) {
    for (let x = 0; x < FRAME_W; x++) {
      if (alphaOf(f, x, y) !== 0) return y;
    }
  }
  return -1;
}

describe('committed boy sheet (character:boy-sheet)', () => {
  it('is a 416x48 strip of 13 frames of 32x48', () => {
    expect(sheet.width).toBe(FRAME_W * FRAME_COUNT);
    expect(sheet.height).toBe(FRAME_H);
  });

  it('has alpha 0 at all four corners of every frame', () => {
    for (let f = 0; f < FRAME_COUNT; f++) {
      expect(alphaOf(f, 0, 0), `frame ${f} top-left`).toBe(0);
      expect(alphaOf(f, FRAME_W - 1, 0), `frame ${f} top-right`).toBe(0);
      expect(alphaOf(f, 0, FRAME_H - 1), `frame ${f} bottom-left`).toBe(0);
      expect(alphaOf(f, FRAME_W - 1, FRAME_H - 1), `frame ${f} bottom-right`).toBe(0);
    }
  });

  it('uses only alpha 0 or 255 on every pixel', () => {
    for (let i = 3; i < sheet.data.length; i += 4) {
      const a = sheet.data[i];
      if (a !== 0 && a !== 255) {
        throw new Error(`pixel ${(i - 3) / 4} has alpha ${a}, expected 0 or 255`);
      }
    }
  });

  it('uses only colours that are in PALETTE for every opaque pixel', () => {
    for (let f = 0; f < FRAME_COUNT; f++) {
      for (let y = 0; y < FRAME_H; y++) {
        for (let x = 0; x < FRAME_W; x++) {
          if (alphaOf(f, x, y) === 0) continue;
          const hex = hexOf(f, x, y);
          expect(PALETTE_SET.has(hex), `frame ${f} (${x},${y}) colour ${hex}`).toBe(true);
        }
      }
    }
  });

  it('contains the four cap and logo colours within the cap rows of every frame', () => {
    for (let f = 0; f < FRAME_COUNT; f++) {
      const top = firstOpaqueRow(f);
      expect(top, `frame ${f} has an opaque row`).toBeGreaterThanOrEqual(0);
      const found = new Set<string>();
      for (let y = top; y <= top + 9; y++) {
        for (let x = 0; x < FRAME_W; x++) {
          if (alphaOf(f, x, y) !== 0) found.add(hexOf(f, x, y));
        }
      }
      for (const colour of CAP_COLOURS) {
        expect(found.has(colour), `frame ${f} cap rows ${top}-${top + 9} contain ${colour}`).toBe(true);
      }
    }
  });

  it('gives walk-right frames 1 and 3 a narrower leg span than frames 2 and 4', () => {
    const together = Math.max(widestOpaqueSpan(2, 38, 46), widestOpaqueSpan(4, 38, 46));
    const apart = Math.min(widestOpaqueSpan(3, 38, 46), widestOpaqueSpan(5, 38, 46));
    expect(together).toBeLessThan(apart);
  });

  it('mirrors walk-right frames into walk-left frames pixel for pixel', () => {
    for (let i = 0; i < 4; i++) {
      const src = 2 + i;
      const dst = 6 + i;
      for (let y = 0; y < FRAME_H; y++) {
        for (let x = 0; x < FRAME_W; x++) {
          const a = rgbaOf(dst, x, y);
          const b = rgbaOf(src, FRAME_W - 1 - x, y);
          expect(a, `frame ${dst} (${x},${y}) mirrors frame ${src} (${FRAME_W - 1 - x},${y})`).toEqual(b);
        }
      }
    }
  });
});
