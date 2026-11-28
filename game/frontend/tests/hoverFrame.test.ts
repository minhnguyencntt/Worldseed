import { describe, expect, it } from 'vitest';
import { hoverFrameGrid, HOVER_FRAME_SIZE } from '../src/art/hoverFrame';
import { gridToRgba } from '../src/lib/gridToRgba';

// Alpha byte of pixel (x, y) in an RGBA buffer produced by gridToRgba.
function alphaAt(img: { width: number; data: Uint8ClampedArray }, x: number, y: number): number {
  return img.data[(y * img.width + x) * 4 + 3];
}

describe('hover frame pixel grid (REQ-296 / UNIT-610)', () => {
  const grid = hoverFrameGrid();
  const img = gridToRgba(grid);
  const last = HOVER_FRAME_SIZE - 1;

  it('centre pixel is transparent: alpha at (8,8) is 0', () => {
    expect(HOVER_FRAME_SIZE).toBe(16);
    expect(alphaAt(img, 8, 8)).toBe(0);
  });

  it('outline is 1 px on all four sides: edges opaque, one step inside transparent', () => {
    for (let i = 0; i <= last; i++) {
      // row 0 and row 15 (full width) are opaque
      expect(alphaAt(img, i, 0), `row 0, col ${i}`).toBe(255);
      expect(alphaAt(img, i, last), `row ${last}, col ${i}`).toBe(255);
      // column 0 and column 15 (full height) are opaque
      expect(alphaAt(img, 0, i), `col 0, row ${i}`).toBe(255);
      expect(alphaAt(img, last, i), `col ${last}, row ${i}`).toBe(255);
    }
    for (let i = 1; i <= last - 1; i++) {
      // row 1 and row 14, between the outline corners
      expect(alphaAt(img, i, 1), `row 1, col ${i}`).toBe(0);
      expect(alphaAt(img, i, last - 1), `row ${last - 1}, col ${i}`).toBe(0);
      // column 1 and column 14, between the outline corners
      expect(alphaAt(img, 1, i), `col 1, row ${i}`).toBe(0);
      expect(alphaAt(img, last - 1, i), `col ${last - 1}, row ${i}`).toBe(0);
    }
  });
});
