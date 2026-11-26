// Unit tests for the boy's walk-right stride frames built by boyFrame.
// boyFrame is pure, so these tests import the real product code and mock nothing.

import { describe, it, expect } from 'vitest';
import { boyFrame, BOY_LEG_ROWS, BOY_ARM_ROWS, BREATH, IDLE_TORSO_HEAD_ROWS } from './boy';
import { PALETTE_RAMPS } from '../lib/palette';

type Grid = number[][];

const FRAME_COUNT = 4;

// Pick the given rows out of a grid, in order, so row ranges can be compared as whole slices.
const rowsOf = (grid: Grid, rows: readonly number[]): number[][] => rows.map((y) => grid[y]);

// Every palette index the ramps can produce: the flat PALETTE_RAMPS list is indexed 0..n-1.
const allowedIndices = (): Set<number> => {
  const count = Object.values(PALETTE_RAMPS).flat().length;
  return new Set(Array.from({ length: count }, (_, i) => i));
};

describe('boyFrame walk-right', () => {
  const grids: Grid[] = Array.from({ length: FRAME_COUNT }, (_, i) =>
    boyFrame('walk-right', i) as Grid,
  );

  it('walk-right grids are pairwise distinct', () => {
    // Given the four walk-right frames (indices 0 to 3),
    // When each pair of frames is compared,
    // Then no two frames are deep-equal.
    for (let a = 0; a < FRAME_COUNT; a++) {
      for (let b = a + 1; b < FRAME_COUNT; b++) {
        expect(grids[a], `walk-right frame ${a} must differ from frame ${b}`).not.toEqual(grids[b]);
      }
    }
  });

  it('frame 0 and frame 2 differ in leg rows and arm rows', () => {
    // Given walk-right frame 0 and frame 2,
    // When the leg rows and arm rows (from the boy.ts constants) are compared,
    // Then both row ranges differ between the two frames.
    const grid0 = grids[0];
    const grid2 = grids[2];
    expect(rowsOf(grid0, BOY_LEG_ROWS), 'leg rows of frame 0 vs frame 2').not.toEqual(
      rowsOf(grid2, BOY_LEG_ROWS),
    );
    expect(rowsOf(grid0, BOY_ARM_ROWS), 'arm rows of frame 0 vs frame 2').not.toEqual(
      rowsOf(grid2, BOY_ARM_ROWS),
    );
  });

  it('walk-right uses only palette indices from PALETTE_RAMPS', () => {
    // Given the four walk-right frames,
    // When every cell is read,
    // Then each cell is an integer palette index that exists in PALETTE_RAMPS.
    const allowed = allowedIndices();
    grids.forEach((grid, frame) => {
      grid.forEach((row, y) => {
        row.forEach((cell, x) => {
          expect(
            allowed.has(cell),
            `walk-right frame ${frame} cell (${x},${y}) = ${cell} is not a PALETTE_RAMPS index`,
          ).toBe(true);
        });
      });
    });
  });
});

// Idle breath (REQ-169): the idle loop is two frames, and frame 1 lifts the IDLE_TORSO_HEAD_ROWS
// (head and torso) by BREATH rows. Arm and leg rows are not in that list, so they stay identical.
const LEG_ROWS_IDLE: readonly number[] = Array.from({ length: 13 }, (_, i) => i + 34);
const ARM_ROWS_IDLE: readonly number[] = Array.from({ length: 13 }, (_, i) => i + 19);

describe('boyFrame idle breath', () => {
  it('idle has exactly 2 frames', () => {
    // Given the idle pose,
    // When boyFrame is called for idle,
    // Then it returns exactly two grids.
    expect(boyFrame('idle')).toHaveLength(2);
  });

  it('idle frame 1 equals frame 0 with IDLE_TORSO_HEAD_ROWS moved up by BREATH', () => {
    // Given idle frame 0 and idle frame 1,
    // When each row r in IDLE_TORSO_HEAD_ROWS of frame 0 is compared with row r - BREATH of frame 1,
    // Then every such row matches, and the arm and leg rows are identical between the two frames.
    const [frame0, frame1] = boyFrame('idle');
    for (const r of IDLE_TORSO_HEAD_ROWS) {
      expect(frame1[r - BREATH], `idle frame 1 row ${r - BREATH} vs frame 0 row ${r}`).toEqual(frame0[r]);
    }
    for (const r of [...ARM_ROWS_IDLE, ...LEG_ROWS_IDLE]) {
      expect(frame1[r], `idle frame 1 row ${r} vs frame 0`).toEqual(frame0[r]);
    }
  });

  it('BREATH is 2', () => {
    // Given the exported BREATH constant,
    // When its value is read,
    // Then it is 2 rows.
    expect(BREATH).toBe(2);
  });
});
