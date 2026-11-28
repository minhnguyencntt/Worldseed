import { describe, it, expect } from 'vitest';
import { BOY_INTERACT_FRAMES, boyInteractFrame, boyInteractFrames } from '../../src/art/boyInteract';
import { boyBodyFront } from '../../src/art/boyBody';
import { CAP_COLOR, LOGO_INDIGO, LOGO_VIOLET, LOGO_ORANGE } from '../../src/art/boyCap';
import { PALETTE_RAMPS, PALETTE } from '../../src/lib/palette';
import { gridToRgba } from '../../src/lib/gridToRgba';

// Opaque cells of a grid: any palette index other than 0 (index 0 is the transparent cell, alpha 0).
const isOpaque = (idx: number): boolean => idx !== 0;

// Count opaque cells of `grid` that are transparent in boyBodyFront(): the pixels the frame adds beyond the body.
function countBeyondBody(grid: number[][]): number {
  const body = boyBodyFront();
  let n = 0;
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      if (isOpaque(grid[y][x]) && !isOpaque(body[y][x])) n++;
    }
  }
  return n;
}

// The RGB triple "r,g,b" of a hex colour string.
const rgbOf = (hex: string): string =>
  `${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)}`;

describe('BOY_INTERACT_FRAMES', () => {
  it('BOY_INTERACT_FRAMES lists exactly three frame indices', () => {
    expect(BOY_INTERACT_FRAMES).toEqual([0, 1, 2]);
  });
});

describe('boyInteractFrames', () => {
  it('interact frames carry the cap: each frame rendered with gridToRgba has the cap and logo colours, 32x48, transparent corners', () => {
    const frames = boyInteractFrames();
    expect(frames).toHaveLength(3);
    const required = [LOGO_INDIGO, LOGO_VIOLET, LOGO_ORANGE, CAP_COLOR].map(rgbOf);
    frames.forEach((grid, i) => {
      const img = gridToRgba(grid);
      expect(img.width, `frame ${i} width`).toBe(32);
      expect(img.height, `frame ${i} height`).toBe(48);
      const opaqueRgb = new Set<string>();
      for (let p = 0; p < img.width * img.height; p++) {
        if (img.data[p * 4 + 3] === 255) {
          opaqueRgb.add(`${img.data[p * 4]},${img.data[p * 4 + 1]},${img.data[p * 4 + 2]}`);
        }
      }
      for (const rgb of required) {
        expect(opaqueRgb.has(rgb), `interact frame ${i} is missing cap/logo colour ${rgb}`).toBe(true);
      }
      const corners = [
        [0, 0],
        [img.width - 1, 0],
        [0, img.height - 1],
        [img.width - 1, img.height - 1],
      ];
      for (const [x, y] of corners) {
        expect(img.data[(y * img.width + x) * 4 + 3], `interact frame ${i} corner (${x},${y}) alpha`).toBe(0);
      }
    });
  });

  it('arm reaches further each frame: opaque pixels absent from boyBodyFront grow from frame 0 to 1 to 2', () => {
    const [c0, c1, c2] = boyInteractFrames().map(countBeyondBody);
    expect(c0, 'frame 0 beyond-body count').toBeLessThan(c1);
    expect(c1, 'frame 1 beyond-body count').toBeLessThan(c2);
  });
});

describe('boyInteractFrame', () => {
  it('the three interact grids are pairwise distinct when serialized', () => {
    expect(new Set(BOY_INTERACT_FRAMES.map((i) => JSON.stringify(boyInteractFrame(i)))).size).toBe(3);
  });

  it('interact colours come only from PALETTE entries (ramps plus the cap and logo colours)', () => {
    // PALETTE = every PALETTE_RAMPS entry followed by CAP_COLOR and the three logo colours from boyCap.ts.
    const allowed = new Set(PALETTE.map(rgbOf));
    for (const i of BOY_INTERACT_FRAMES) {
      const grid = boyInteractFrame(i);
      // Every cell must be a valid palette index; its resolved colour must be a PALETTE entry.
      for (const row of grid) {
        for (const idx of row) {
          expect(Number.isInteger(idx) && idx >= 0 && idx < PALETTE.length, `index ${idx} is outside PALETTE`).toBe(true);
        }
      }
      const img = gridToRgba(grid);
      for (let p = 0; p < img.width * img.height; p++) {
        const o = p * 4;
        const rgb = `${img.data[o]},${img.data[o + 1]},${img.data[o + 2]}`;
        expect(allowed.has(rgb), `colour ${rgb} at pixel ${p} of interact frame ${i} is not in PALETTE`).toBe(true);
      }
    }
  });
});
