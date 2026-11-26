import { describe, it, expect } from 'vitest';
import { BOY_WALK_FRAMES, BOY_LEG_ROWS, BOY_ARM_ROWS, BOY_SHEET_SOURCE, BREATH, boyFrame } from '../src/art/boy';
import { boyIdleFrames } from '../src/art/boyIdle';
import { boyInteractFrames } from '../src/art/boyInteract';

type Frame = number[][];

const height = (f: Frame): number => f.length;
const width = (f: Frame): number => (f[0] ? f[0].length : 0);
const cell = (f: Frame, x: number, y: number): number => f[y][x];
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
const gridsEqual = (a: Frame, b: Frame): boolean => {
  if (height(a) !== height(b) || width(a) !== width(b)) return false;
  for (let y = 0; y < height(a); y++) {
    for (let x = 0; x < width(a); x++) {
      if (cell(a, x, y) !== cell(b, x, y)) return false;
    }
  }
  return true;
};

describe('boy walk-left frames', () => {
  const frames = BOY_WALK_FRAMES['walk-left'] as Frame[];

  it('boy walk-left: has 4 frames indexed 0 to 3', () => {
    // Given the walk-left clip, When its frames are read, Then there are four frames of identical size.
    expect(frames).toHaveLength(4);
    frames.forEach((f) => {
      expect(height(f)).toBe(height(frames[0]));
      expect(width(f)).toBe(width(frames[0]));
    });
  });

  it('boy walk-left: frames 0 and 2 differ in a leg row', () => {
    // Given frames 0 and 2 of walk-left, When the leg rows are compared, Then at least one leg cell differs.
    const f0 = frames[0];
    const f2 = frames[2];
    const w = width(f0);
    const diff = BOY_LEG_ROWS.some((y) => range(w).some((x) => cell(f0, x, y) !== cell(f2, x, y)));
    expect(diff).toBe(true);
  });

  it('boy walk-left: frames 0 and 2 differ in an arm row', () => {
    // Given frames 0 and 2 of walk-left, When the arm rows are compared, Then at least one arm cell differs.
    const f0 = frames[0];
    const f2 = frames[2];
    const w = width(f0);
    const diff = BOY_ARM_ROWS.some((y) => range(w).some((x) => cell(f0, x, y) !== cell(f2, x, y)));
    expect(diff).toBe(true);
  });
});

describe('boy walk-right frames', () => {
  const left = BOY_WALK_FRAMES['walk-left'] as Frame[];
  const right = BOY_WALK_FRAMES['walk-right'] as Frame[];

  it('boy walk-right: frame n mirrors walk-left frame n', () => {
    // Given walk-right and walk-left, When each frame n is compared cell by cell mirrored across the width,
    // Then every cell of right[n] at (x, y) equals left[n] at (width - 1 - x, y).
    expect(right).toHaveLength(4);
    for (let n = 0; n < 4; n++) {
      const h = height(left[n]);
      const w = width(left[n]);
      expect(height(right[n])).toBe(h);
      expect(width(right[n])).toBe(w);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          expect(cell(right[n], x, y)).toBe(cell(left[n], w - 1 - x, y));
        }
      }
    }
  });
});

describe('boy sheet frame order', () => {
  const sheet = BOY_SHEET_SOURCE.frames as Frame[];

  it('boy sheet frame order: has 13 frames', () => {
    // Given BOY_SHEET_SOURCE, When its frames are read, Then the sheet holds exactly 13 frames.
    expect(sheet).toHaveLength(13);
  });

  it('boy sheet frame order: indices 0-1 are idle, 2-5 walk-right, 6-9 walk-left, 10-12 interact', () => {
    // Given BOY_SHEET_SOURCE, When each index is compared with its pose source grid,
    // Then 0-1 match the idle frames, 2-5 the walk-right frames, 6-9 the walk-left frames and 10-12 the interact frames.
    const idle = boyIdleFrames() as Frame[];
    const right = BOY_WALK_FRAMES['walk-right'] as Frame[];
    const left = BOY_WALK_FRAMES['walk-left'] as Frame[];
    const interact = boyInteractFrames() as Frame[];
    const expected: Frame[] = [...idle, ...right, ...left, ...interact];
    expect(expected).toHaveLength(13);
    for (let i = 0; i < 13; i++) {
      expect(gridsEqual(sheet[i], expected[i]), `sheet index ${i}`).toBe(true);
    }
  });
});

describe('boy walk frames per facing', () => {
  const F = BOY_WALK_FRAMES as Record<'walk-left' | 'walk-right', Frame[]>;

  it('boy walk frames: pairwise distinct per facing', () => {
    // Given the four frames of each facing, When every pair i < j is compared,
    // Then the two grids differ in at least one cell.
    for (const facing of ['walk-left', 'walk-right'] as const) {
      for (let i = 0; i < 4; i++) {
        for (let j = i + 1; j < 4; j++) {
          expect(gridsEqual(F[facing][i], F[facing][j])).toBe(false);
        }
      }
    }
  });
});

// UNIT-338: idle frame 1 is frame 0 with its body rows moved up by BREATH. Body rows are 0 to 33
// (head, torso and arms); the legs start at row 34 and stay on their rows. Vacated rows are empty (0).
const IDLE_BODY_BOTTOM_ROW = 33;
const IDLE_EMPTY = 0;

// Given an idle frame 0 grid and BREATH,
// When body rows are shifted up by BREATH and the legs are kept,
// Then row y of the result is row y + BREATH for body rows still inside the body, empty for the
// vacated bottom body rows, and unchanged for the leg rows and below.
function shiftUp(frame0: Frame, breath: number): Frame {
  return frame0.map((row, y) => {
    if (y > IDLE_BODY_BOTTOM_ROW) return row.slice();
    if (y + breath <= IDLE_BODY_BOTTOM_ROW) return frame0[y + breath].slice();
    return row.map(() => IDLE_EMPTY);
  });
}

describe('boy idle breath (UNIT-338)', () => {
  it('BREATH is at least 2', () => {
    // Given the exported BREATH constant in art/boy.ts,
    // When its value is read, Then it is at least 2 pixel rows.
    expect(BREATH).toBeGreaterThanOrEqual(2);
  });

  it('idle frame 1 equals idle frame 0 shifted up by BREATH', () => {
    // Given idle frame 0 and idle frame 1 from boyFrame('idle'),
    // When frame 0 is shifted up by BREATH body rows with the legs kept,
    // Then the shifted grid equals idle frame 1 exactly.
    const [idleFrame0, idleFrame1] = boyFrame('idle') as Frame[];
    expect(idleFrame1).toEqual(shiftUp(idleFrame0, BREATH));
  });
});
