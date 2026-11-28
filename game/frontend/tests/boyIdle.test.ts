import { describe, it, expect } from 'vitest';
import { shiftBreath, boyIdleFrames, BODY_BOTTOM_ROW } from '../src/art/boyIdle';
import { BREATH, IDLE_TORSO_HEAD_ROWS } from '../src/art/boy';
import { createGrid, fillRect } from '../src/art/draw';
import type { Grid } from '../src/art/types';
import { gridToRgba } from '../src/lib/gridToRgba';
import { PALETTE } from '../src/lib/palette';
import { CAP_COLOR, LOGO_INDIGO, LOGO_VIOLET, LOGO_ORANGE } from '../src/art/boyCap';

// Returns the RGB hex colours (lower case) of every opaque pixel in a grid, via gridToRgba.
function opaqueHexColours(grid: Grid): Set<string> {
  const img = gridToRgba(grid);
  const out = new Set<string>();
  for (let o = 0; o < img.data.length; o += 4) {
    if (img.data[o + 3] === 0) continue;
    const hex = '#' + [img.data[o], img.data[o + 1], img.data[o + 2]]
      .map((v) => v.toString(16).padStart(2, '0')).join('');
    out.add(hex);
  }
  return out;
}

// Alpha byte of pixel (x, y) in the RGBA image of a grid.
function alphaAt(grid: Grid, x: number, y: number): number {
  const img = gridToRgba(grid);
  return img.data[(y * img.width + x) * 4 + 3];
}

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

    // Each head and torso row r shows frame0 row r + BREATH, so its content moves up by BREATH.
    for (const r of IDLE_TORSO_HEAD_ROWS) {
      expect(out[r]).toEqual(frame0[r + BREATH]);
    }

    // Rows outside IDLE_TORSO_HEAD_ROWS keep their frame 0 content (arms, legs, and rows above the head).
    for (let y = 0; y < frame0.length; y++) {
      if (!IDLE_TORSO_HEAD_ROWS.includes(y)) expect(out[y]).toEqual(frame0[y]);
    }
  });
});

describe('boyIdleFrames', () => {
  it('boyIdleFrames returns exactly two frames', () => {
    // Given the idle art, When the frames are built, Then there are two frames (stand and breath).
    expect(boyIdleFrames()).toHaveLength(2);
  });

  it('idle frames use cap colours: both frames contain LOGO_INDIGO, LOGO_VIOLET, LOGO_ORANGE and CAP_COLOR', () => {
    // Given each idle frame, When rendered with gridToRgba, Then the four cap and logo colours from boyCap.ts appear.
    const frames = boyIdleFrames();
    frames.forEach((frame, i) => {
      const colours = opaqueHexColours(frame);
      for (const hex of [LOGO_INDIGO, LOGO_VIOLET, LOGO_ORANGE, CAP_COLOR]) {
        expect(colours.has(hex.toLowerCase()), `frame ${i} is missing ${hex}`).toBe(true);
      }
    });
  });

  it('idle frames have transparent corners: all 4 corners of both frames have alpha 0', () => {
    // Given each idle frame, When rendered, Then the top-left, top-right, bottom-left and bottom-right pixels are transparent.
    const frames = boyIdleFrames();
    frames.forEach((frame, i) => {
      const w = frame[0].length;
      const h = frame.length;
      const corners: [number, number][] = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]];
      for (const [x, y] of corners) {
        expect(alphaAt(frame, x, y), `frame ${i} corner (${x},${y})`).toBe(0);
      }
    });
  });

  it('idle frames differ by breath: frame 1 is not equal to frame 0', () => {
    // Given the two idle frames, When compared, Then frame 1 differs from frame 0.
    const [frame0, frame1] = boyIdleFrames();
    expect(frame1).not.toEqual(frame0);
  });

  it('idle frame 1 equals shiftBreath(frame 0)', () => {
    // Given frame 0, When frame 1 is compared with shiftBreath applied to frame 0, Then they are equal.
    const [frame0, frame1] = boyIdleFrames();
    expect(frame1).toEqual(shiftBreath(frame0));
  });

  it('idle palette indices used by the cap and logo are present in PALETTE', () => {
    // Given the cap and logo hexes, When looked up in PALETTE, Then each one has an index (grids store indices).
    for (const hex of [CAP_COLOR, LOGO_INDIGO, LOGO_VIOLET, LOGO_ORANGE]) {
      expect(PALETTE.map((h) => h.toLowerCase())).toContain(hex.toLowerCase());
    }
  });
});
