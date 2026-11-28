import { describe, it, expect } from 'vitest';
import { alphaGridToRgba, gridToRgba } from '../src/lib/gridToRgba';
import { PALETTE } from '../src/lib/palette';
import type { AlphaGrid } from '../src/art/lightShapes';

const toHex = (r: number, g: number, b: number): string =>
  '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

describe('alphaGridToRgba', () => {
  describe('alpha and colour', () => {
    it('keeps each AlphaGrid alpha value and fills RGB from the colour', () => {
      // Given a 2x2 AlphaGrid with alpha [[0,32],[64,127]] and colour #ffffff,
      // When rendered, Then the alpha bytes are 0,32,64,127 and every RGB byte is 255.
      const alpha: AlphaGrid = { width: 2, height: 2, alpha: [[0, 32], [64, 127]] };
      const img = alphaGridToRgba(alpha, '#ffffff');

      expect(img.width).toBe(2);
      expect(img.height).toBe(2);
      expect(img.data[3]).toBe(0);
      expect(img.data[7]).toBe(32);
      expect(img.data[11]).toBe(64);
      expect(img.data[15]).toBe(127);
      for (let p = 0; p < 4; p++) {
        expect(img.data[p * 4]).toBe(255);
        expect(img.data[p * 4 + 1]).toBe(255);
        expect(img.data[p * 4 + 2]).toBe(255);
      }
    });
  });
});

describe('gridToRgba', () => {
  describe('dimensions and palette', () => {
    it('returns width, height and RGBA data sized to the grid', () => {
      // Given a 3x2 grid, When converted, Then width=3, height=2 and data holds 4 bytes per pixel.
      const img = gridToRgba([[0, 1, 2], [3, 4, 5]]);
      expect(img.width).toBe(3);
      expect(img.height).toBe(2);
      expect(img.data.length).toBe(24);
    });

    it('only emits palette colours with full alpha for every palette index', () => {
      // Given a grid using every palette index 0..47, When converted,
      // Then each pixel maps back to a palette hex colour; index 0 is transparent (alpha 0),
      // every other index has alpha 255.
      const allIndices = PALETTE.map((_, i) => i);
      const img = gridToRgba([allIndices]);
      const paletteSet = new Set(PALETTE.map((hex) => hex.toLowerCase()));

      for (let x = 0; x < img.width; x++) {
        const o = x * 4;
        const hex = toHex(img.data[o], img.data[o + 1], img.data[o + 2]);
        expect(paletteSet.has(hex)).toBe(true);
        expect(img.data[o + 3]).toBe(x === 0 ? 0 : 255);
      }
    });
  });

  describe('errors and determinism', () => {
    it('throws when a palette index equals the palette length', () => {
      // Given an index one past the end of the palette, When converted, Then it throws.
      expect(() => gridToRgba([[PALETTE.length]])).toThrow();
    });

    it('throws when a palette index is negative', () => {
      // Given a negative index, When converted, Then it throws.
      expect(() => gridToRgba([[-1]])).toThrow();
    });

    it('throws when a palette index is not an integer', () => {
      // Given a fractional index, When converted, Then it throws.
      expect(() => gridToRgba([[1.5]])).toThrow();
    });

    it('throws when rows have different lengths', () => {
      // Given a ragged grid [[0,1],[0]], When converted, Then it throws.
      expect(() => gridToRgba([[0, 1], [0]])).toThrow();
    });

    it('throws when the grid is empty', () => {
      // Given an empty grid, When converted, Then it throws.
      expect(() => gridToRgba([])).toThrow();
    });

    it('produces identical pixel data when converting the same grid twice', () => {
      // Given the same grid, When converted twice, Then both results hold equal pixel data.
      const grid = [[0, 7, 13], [21, 34, 47]];
      const a = gridToRgba(grid);
      const b = gridToRgba(grid);
      expect(Array.from(a.data)).toEqual(Array.from(b.data));
    });
  });
});
