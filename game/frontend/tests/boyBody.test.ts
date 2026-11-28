// Unit tests for the boy body grids (boyBodyFront, boyBodySide) from art/boyBody.ts.
// Pure in-memory: the real grids are imported and checked through gridToRgba. No file, server or browser is used.

import { describe, it, expect } from 'vitest';
import { boyBodyFront, boyBodySide, BODY_MATERIALS, BODY_OUTLINE } from '../src/art/boyBody';
import { gridToRgba } from '../src/lib/gridToRgba';

type Grid = number[][];

const W = 32;
const H = 48;

const views: ReadonlyArray<readonly [string, () => Grid]> = [
  ['front', boyBodyFront],
  ['side', boyBodySide],
];

const isOpaque = (grid: Grid, x: number, y: number): boolean => grid[y][x] !== 0;

// An opaque pixel is an outline candidate when it is on the frame edge or has a transparent 4-neighbour.
const touchesTransparencyOrEdge = (grid: Grid, x: number, y: number): boolean => {
  if (x === 0 || y === 0 || x === W - 1 || y === H - 1) return true;
  return grid[y - 1][x] === 0 || grid[y + 1][x] === 0 || grid[y][x - 1] === 0 || grid[y][x + 1] === 0;
};

describe.each(views)('boyBody %s view dimensions and shades', (_name, make) => {
  const grid = make();

  it('is 32 columns wide and 48 rows tall', () => {
    // Given the body grid for this view,
    // Then it has 48 rows, each 32 columns wide.
    expect(grid).toHaveLength(H);
    for (const row of grid) expect(row).toHaveLength(W);
  });

  it('uses at least three distinct shades per material, each present in the grid', () => {
    // Given BODY_MATERIALS and the body grid,
    // Then every material lists at least 3 distinct shade indexes and each index occurs in the grid.
    const used = new Set(grid.flat());
    for (const [material, shades] of Object.entries(BODY_MATERIALS)) {
      expect(new Set(shades).size, `${material} distinct shades`).toBeGreaterThanOrEqual(3);
      for (const shade of shades) {
        expect(used.has(shade), `${material} shade ${shade} in ${_name} grid`).toBe(true);
      }
    }
  });
});

describe.each(views)('boyBody %s view outline', (_name, make) => {
  const grid = make();

  it('paints every opaque edge pixel with BODY_OUTLINE', () => {
    // Given the body grid after the outline pass,
    // When every opaque pixel with a transparent 4-neighbour or on the frame edge is checked,
    // Then it equals BODY_OUTLINE.
    let checked = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (!isOpaque(grid, x, y) || !touchesTransparencyOrEdge(grid, x, y)) continue;
        checked++;
        expect(grid[y][x], `outline at (${x},${y}) in ${_name}`).toBe(BODY_OUTLINE);
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('contains at least one outline pixel', () => {
    // Given the body grid,
    // Then at least one pixel equals BODY_OUTLINE.
    expect(grid.flat()).toContain(BODY_OUTLINE);
  });
});

describe.each(views)('boyBody %s view transparency', (_name, make) => {
  const grid = make();
  const img = gridToRgba(grid);

  const alphaAt = (x: number, y: number): number => img.data[(y * W + x) * 4 + 3];

  it('has alpha 0 on all four corners', () => {
    // Given the body grid converted by gridToRgba,
    // Then the corners (0,0), (31,0), (0,47) and (31,47) have alpha 0.
    expect(img.width).toBe(W);
    expect(img.height).toBe(H);
    for (const [x, y] of [[0, 0], [31, 0], [0, 47], [31, 47]] as const) {
      expect(alphaAt(x, y), `corner (${x},${y}) in ${_name}`).toBe(0);
    }
  });

  it('gives alpha 0 to every transparent pixel and alpha 255 to every opaque pixel', () => {
    // Given the body grid converted by gridToRgba,
    // Then each transparent grid pixel has alpha 0 and each opaque grid pixel has alpha 255.
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const expected = isOpaque(grid, x, y) ? 255 : 0;
        expect(alphaAt(x, y), `alpha at (${x},${y}) in ${_name}`).toBe(expected);
      }
    }
  });
});
