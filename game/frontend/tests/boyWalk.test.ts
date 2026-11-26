import { describe, it, expect } from 'vitest';
import { walkLeftFrame, BOY_WALK_FRAMES, BOY_LEG_ROWS, BOY_ARM_ROWS } from '../src/art/boyWalk';

type Frame = number[][];

const height = (f: Frame): number => f.length;
const width = (f: Frame): number => (f[0] ? f[0].length : 0);
const cell = (f: Frame, x: number, y: number): number => f[y][x];
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
const serialize = (f: Frame): string => f.map((row) => row.join(',')).join(';');

const left = BOY_WALK_FRAMES['walk-left'] as Frame[];
const right = BOY_WALK_FRAMES['walk-right'] as Frame[];

describe('boyWalk walk frames', () => {
  it('boyWalk walk frames: walk-left has 4 frames built by walkLeftFrame', () => {
    // Given the boyWalk module, When walk-left frames are read, Then there are four frames
    // and each equals walkLeftFrame for its phase.
    expect(left).toHaveLength(4);
    for (let n = 0; n < 4; n++) {
      expect(serialize(left[n])).toBe(serialize(walkLeftFrame(n as 0 | 1 | 2 | 3)));
    }
  });

  it('boyWalk walk frames: the 4 walk-left frames are pairwise distinct', () => {
    // Given the four walk-left frames, When their serialized grids are collected into a set,
    // Then the set has 4 entries.
    const frames = BOY_WALK_FRAMES['walk-left'] as Frame[];
    expect(new Set(frames.map(serialize)).size).toBe(4);
  });

  it('boyWalk walk frames: frames 0 and 2 differ in a leg row', () => {
    // Given walk-left frames 0 and 2, When the leg rows are compared, Then at least one leg cell differs.
    const f0 = left[0];
    const f2 = left[2];
    const w = width(f0);
    const diff = BOY_LEG_ROWS.some((y) => range(w).some((x) => cell(f0, x, y) !== cell(f2, x, y)));
    expect(diff).toBe(true);
  });

  it('boyWalk walk frames: frames 0 and 2 differ in an arm row', () => {
    // Given walk-left frames 0 and 2, When the arm rows are compared, Then at least one arm cell differs.
    const f0 = left[0];
    const f2 = left[2];
    const w = width(f0);
    const diff = BOY_ARM_ROWS.some((y) => range(w).some((x) => cell(f0, x, y) !== cell(f2, x, y)));
    expect(diff).toBe(true);
  });

  it('boyWalk walk frames: walk-right frame n mirrors walk-left frame n horizontally', () => {
    // Given walk-left and walk-right frames, When each walk-right frame n is compared cell by cell,
    // Then right[n] at (x, y) equals left[n] at (width - 1 - x, y).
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
