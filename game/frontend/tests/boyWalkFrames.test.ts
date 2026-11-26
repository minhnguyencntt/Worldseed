import { describe, it, expect } from 'vitest';
import { BOY_WALK_FRAMES, BOY_LEG_ROWS, BOY_ARM_ROWS } from '../src/art/boyWalk';
import { PALETTE_RAMPS } from '../src/lib/palette';

type Frame = number[][];

const left = BOY_WALK_FRAMES['walk-left'] as Frame[];
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
const rowsOf = (f: Frame, rows: number[]): number[][] => rows.map((y) => f[y]);

describe('boyWalk walk-left frames (verify)', () => {
  it('walk_left_four_distinct_frames: walk-left has four distinct grids', () => {
    // Given the walk-left frames from BOY_WALK_FRAMES,
    // When each grid is serialized with JSON.stringify,
    // Then there are exactly four frames and all four serialized strings are distinct.
    const grids = left;
    expect(BOY_WALK_FRAMES['walk-left']).toHaveLength(4);
    expect(new Set(grids.map((g) => JSON.stringify(g))).size).toBe(4);
  });

  it('walk_left_frame0_vs_frame2_leg_arm: frames 0 and 2 differ in leg and arm rows', () => {
    // Given walk-left frames 0 and 2,
    // When the leg rows and the arm rows are compared row by row,
    // Then at least one leg row differs and at least one arm row differs.
    const f0 = left[0];
    const f2 = left[2];
    expect(rowsOf(f0, BOY_LEG_ROWS)).not.toEqual(rowsOf(f2, BOY_LEG_ROWS));
    expect(rowsOf(f0, BOY_ARM_ROWS)).not.toEqual(rowsOf(f2, BOY_ARM_ROWS));
  });

  it('walk_left_palette_only: every walk-left colour is a PALETTE_RAMPS entry', () => {
    // Given the four walk-left grids,
    // When every colour index used in them is collected,
    // Then each colour is one of the PALETTE_RAMPS colours.
    // Grid cells hold palette indices (rampIndex = ramp position * 6 + step), so each index is
    // resolved to its hex colour through the flattened ramps before the check.
    const ramps = Object.values(PALETTE_RAMPS).flat() as string[];
    const indices = new Set<number>();
    for (const grid of left) {
      for (const row of grid) {
        for (const idx of row) indices.add(idx);
      }
    }
    expect(indices.size).toBeGreaterThan(0);
    for (const idx of indices) {
      const colour = ramps[idx];
      expect(colour, `palette index ${idx}`).toBeDefined();
      expect(ramps).toContain(colour);
    }
  });
});
