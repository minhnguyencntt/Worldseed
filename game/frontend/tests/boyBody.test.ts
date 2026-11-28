// Unit tests for the boy body grids (boyBodyFront, boyBodySide) from art/boyBody.ts.
// Pure in-memory: the real grids are imported and checked through gridToRgba. No file, server or browser is used.

import { describe, it, expect } from 'vitest';
import { boyBodyFront, boyBodySide, BODY_MATERIALS, BODY_OUTLINE } from '../src/art/boyBody';
import { gridToRgba, TRANSPARENT_INDEX } from '../src/lib/gridToRgba';

type Grid = number[][];

const W = 32;
const H = 48;

const views: ReadonlyArray<readonly [string, () => Grid]> = [
  ['front', boyBodyFront],
  ['side', boyBodySide],
];

const isOpaque = (grid: Grid, x: number, y: number): boolean => grid[y][x] !== TRANSPARENT_INDEX;

// The 8 neighbour offsets (every direction except the pixel itself).
const OFFSETS_8: ReadonlyArray<readonly [number, number]> = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0],           [1, 0],
  [-1, 1],  [0, 1],  [1, 1],
];

const OFFSETS_4: ReadonlyArray<readonly [number, number]> = [
  [0, -1], [-1, 0], [1, 0], [0, 1],
];

// A neighbour counts as "void" when it is outside the grid or is the transparent index.
const isVoidAt = (grid: Grid, x: number, y: number): boolean => {
  const row = grid[y];
  if (row === undefined) return true;
  const v = row[x];
  return v === undefined || v === TRANSPARENT_INDEX;
};

const touchesVoid8 = (grid: Grid, x: number, y: number): boolean =>
  OFFSETS_8.some(([dx, dy]) => isVoidAt(grid, x + dx, y + dy));

const hasOutlineNeighbour4 = (grid: Grid, x: number, y: number): boolean =>
  OFFSETS_4.some(([dx, dy]) => grid[y + dy]?.[x + dx] === BODY_OUTLINE);

describe('boyBody materials', () => {
  it.each(views)('shows at least three distinct shades for every material in the %s grid', (_name, make) => {
    // Given the front or side body grid and every entry of BODY_MATERIALS,
    // When the grid values that belong to each material's indices are collected,
    // Then each material has at least 3 distinct values present in the grid.
    const grid = make();
    const gridValues = new Set(grid.flat());
    for (const [material, shades] of Object.entries(BODY_MATERIALS)) {
      const presentShades = new Set(shades.filter((shade) => gridValues.has(shade)));
      expect(presentShades.size, `${material} distinct shades in ${_name} grid`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('boyBody outline', () => {
  it.each(views)('paints every opaque pixel with a transparent 8-neighbour as BODY_OUTLINE in the %s grid', (_name, make) => {
    // Given the front or side body grid after the outline pass,
    // When every opaque pixel with a transparent or off-frame 8-neighbour is checked,
    // Then the pixel equals BODY_OUTLINE or one of its 4-neighbours equals BODY_OUTLINE.
    const grid = make();
    let checked = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (!isOpaque(grid, x, y) || !touchesVoid8(grid, x, y)) continue;
        checked++;
        const ok = grid[y][x] === BODY_OUTLINE || hasOutlineNeighbour4(grid, x, y);
        expect(ok, `outline rule at (${x},${y}) in ${_name} grid`).toBe(true);
      }
    }
    expect(checked, `edge pixels checked in ${_name} grid`).toBeGreaterThan(0);
  });
});

describe('boyBody transparency', () => {
  it.each(views)('renders the %s grid as 32 by 48 with transparent alpha where the grid is transparent', (_name, make) => {
    // Given the front or side body grid converted by gridToRgba,
    // When the image dimensions and per-pixel alpha are read,
    // Then the grid is 32 wide and 48 high, the 4 corners have alpha 0,
    // every TRANSPARENT_INDEX pixel has alpha 0, and every other pixel has alpha 255.
    const grid = make();
    expect(grid).toHaveLength(H);
    for (const row of grid) expect(row).toHaveLength(W);

    const img = gridToRgba(grid);
    expect(img.width).toBe(W);
    expect(img.height).toBe(H);

    const alphaAt = (x: number, y: number): number => img.data[(y * W + x) * 4 + 3];

    for (const [x, y] of [[0, 0], [W - 1, 0], [0, H - 1], [W - 1, H - 1]] as const) {
      expect(alphaAt(x, y), `corner (${x},${y}) in ${_name} grid`).toBe(0);
    }

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const expected = grid[y][x] === TRANSPARENT_INDEX ? 0 : 255;
        expect(alphaAt(x, y), `alpha at (${x},${y}) in ${_name} grid`).toBe(expected);
      }
    }
  });
});
