import { describe, it, expect } from 'vitest';
import { shiftBreath, BODY_BOTTOM_ROW } from '../src/art/boyIdle';
import { BREATH, IDLE_TORSO_HEAD_ROWS } from '../src/art/boy';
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

  it('shiftBreath moves IDLE_TORSO_HEAD_ROWS up by BREATH and leaves every other row unchanged', () => {
    const frame0 = buildFrame0();
    const out = shiftBreath(frame0);

    // Each head and torso row r takes the content of frame0 row r, written BREATH rows higher.
    for (const r of IDLE_TORSO_HEAD_ROWS) {
      expect(out[r - BREATH]).toEqual(frame0[r]);
    }

    // Rows that are not a moved destination keep their frame 0 content (arms, legs, and rows above the head).
    const destinations = new Set(IDLE_TORSO_HEAD_ROWS.map((r) => r - BREATH));
    for (let y = 0; y < frame0.length; y++) {
      if (!destinations.has(y)) expect(out[y]).toEqual(frame0[y]);
    }
  });
});
