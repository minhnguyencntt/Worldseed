// Unit tests for the three boy interact frames (REQ-148). Pure functions: no mocks.
import { describe, expect, it } from 'vitest';
import { BOY_INTERACT_FRAME_COUNT, boyInteractFrame } from './boy';
import { PALETTE_RAMPS } from '../lib/palette';

type Grid = number[][];

// Valid palette index: an integer in 0..(total palette entries - 1), the flat ramp index space used by rampIndex.
const PALETTE_SIZE = Object.values(PALETTE_RAMPS).reduce((n, steps) => n + steps.length, 0);
const isValidPaletteIndex = (v: number): boolean => Number.isInteger(v) && v >= 0 && v < PALETTE_SIZE;

// True when the two grids differ in at least one cell (same dimensions assumed; a size change also counts).
function differs(a: Grid, b: Grid): boolean {
  if (a.length !== b.length) return true;
  for (let y = 0; y < a.length; y++) {
    if (a[y].length !== b[y].length) return true;
    for (let x = 0; x < a[y].length; x++) if (a[y][x] !== b[y][x]) return true;
  }
  return false;
}

describe('boyInteract', () => {
  it('test interact has 3 frames: BOY_INTERACT_FRAME_COUNT is 3 and three grids are returned', () => {
    expect(BOY_INTERACT_FRAME_COUNT).toBe(3);
    expect([0, 1, 2].map(boyInteractFrame)).toHaveLength(3);
  });

  it('test every pair of interact grids differs: each pair differs in at least one cell', () => {
    const [a, b, c] = [0, 1, 2].map(boyInteractFrame);
    expect(differs(a, b)).toBe(true);
    expect(differs(a, c)).toBe(true);
    expect(differs(b, c)).toBe(true);
  });

  it('test interact cells use palette indices: every cell is an integer palette index from PALETTE_RAMPS', () => {
    for (const g of [0, 1, 2].map(boyInteractFrame)) {
      for (const row of g) for (const v of row) expect(Number.isInteger(v) && isValidPaletteIndex(v)).toBe(true);
    }
  });
});
