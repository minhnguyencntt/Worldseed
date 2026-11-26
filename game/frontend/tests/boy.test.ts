import { describe, it, expect } from 'vitest';
import { BOY_WALK_FRAMES, BOY_LEG_ROWS, BOY_ARM_ROWS } from '../src/art/boy';

type Frame = number[][];

const height = (f: Frame): number => f.length;
const width = (f: Frame): number => (f[0] ? f[0].length : 0);
const cell = (f: Frame, x: number, y: number): number => f[y][x];
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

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
