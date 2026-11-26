import { describe, it, expect } from 'vitest';
import { BOY_INTERACT_FRAMES, boyInteractFrame } from '../../src/art/boyInteract';
import { PALETTE_RAMPS, PALETTE } from '../../src/lib/palette';
import { gridToRgba } from '../../src/lib/gridToRgba';

// Set of "r,g,b" triples parsed from every hex value in PALETTE_RAMPS.
// PALETTE_RAMPS is an object of ramps, so its values are flattened to get the colours.
function paletteRgbSet(): Set<string> {
  const set = new Set<string>();
  for (const steps of Object.values(PALETTE_RAMPS)) {
    for (const hex of steps) {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      set.add(`${r},${g},${b}`);
    }
  }
  return set;
}

describe('BOY_INTERACT_FRAMES', () => {
  it('BOY_INTERACT_FRAMES lists exactly three frame indices', () => {
    expect(BOY_INTERACT_FRAMES).toEqual([0, 1, 2]);
  });
});

describe('boyInteractFrame', () => {
  it('the three interact grids are pairwise distinct when serialized', () => {
    expect(new Set(BOY_INTERACT_FRAMES.map((i) => JSON.stringify(boyInteractFrame(i)))).size).toBe(3);
  });

  it('interact colours come only from PALETTE_RAMPS entries', () => {
    const allowed = paletteRgbSet();
    for (const i of BOY_INTERACT_FRAMES) {
      const grid = boyInteractFrame(i);
      // Every cell must be a valid palette index; its resolved colour must be a PALETTE_RAMPS entry.
      for (const row of grid) {
        for (const idx of row) {
          expect(Number.isInteger(idx) && idx >= 0 && idx < PALETTE.length, `index ${idx} is outside PALETTE`).toBe(true);
        }
      }
      const img = gridToRgba(grid);
      for (let p = 0; p < img.width * img.height; p++) {
        const o = p * 4;
        const rgb = `${img.data[o]},${img.data[o + 1]},${img.data[o + 2]}`;
        expect(allowed.has(rgb), `colour ${rgb} at pixel ${p} of interact frame ${i} is not in PALETTE_RAMPS`).toBe(true);
      }
    }
  });
});
