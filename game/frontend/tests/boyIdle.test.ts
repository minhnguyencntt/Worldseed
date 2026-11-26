import { describe, it, expect } from 'vitest';
import { shiftBreath, BODY_BOTTOM_ROW } from '../src/art/boyIdle';
import { BREATH } from '../src/art/boy';
import { createGrid, fillRect } from '../src/art/draw';
import type { Grid } from '../src/art/types';

// Empty cell value used by shiftBreath for vacated rows (boyIdle.ts EMPTY = 0).
const EMPTY = 0;

// Synthetic frame 0: each row y is filled with colour value y + 1, so every row is
// distinct from its neighbours and from EMPTY. A wrong shift amount is therefore visible.
function buildFrame0(): Grid {
  const height = BODY_BOTTOM_ROW + 3;
  const frame0 = createGrid(8, height, EMPTY);
  for (let y = 0; y < height; y++) {
    fillRect(frame0, 0, y, 8, 1, y + 1);
  }
  return frame0;
}

describe('shiftBreath', () => {
  it('shiftBreath keeps width and height', () => {
    const frame0 = buildFrame0();
    const out = shiftBreath(frame0);
    // Grid is number[][]: height is the row count, width is the length of each row.
    expect(out.length).toBe(frame0.length);
    expect(out[0].length).toBe(frame0[0].length);
  });

  it('shiftBreath moves body rows up by BREATH', () => {
    const frame0 = buildFrame0();
    const out = shiftBreath(frame0);

    // Body rows 0..BODY_BOTTOM_ROW - BREATH take the content of frame0 BREATH rows below.
    for (let y = 0; y <= BODY_BOTTOM_ROW - BREATH; y++) {
      expect(out[y]).toEqual(frame0[y + BREATH]);
    }

    // The vacated rows at the bottom of the body hold only the empty cell value.
    for (let y = BODY_BOTTOM_ROW - BREATH + 1; y <= BODY_BOTTOM_ROW; y++) {
      expect(out[y].every((cell) => cell === EMPTY)).toBe(true);
    }

    // Rows below the body (legs and beyond) are unchanged.
    for (let y = BODY_BOTTOM_ROW + 1; y < frame0.length; y++) {
      expect(out[y]).toEqual(frame0[y]);
    }
  });
});
