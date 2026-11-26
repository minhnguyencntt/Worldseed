import { describe, it, expect } from 'vitest';
import { BOY_IDLE_FRAMES, boyIdleFrames, serializeGrid, shiftBreath } from './boyIdle';
import { gridToRgba } from '../lib/gridToRgba';
import { PALETTE_RAMPS } from '../lib/palette';

// Set of "r,g,b" triples parsed from every hex value in PALETTE_RAMPS.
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

describe('BOY_IDLE_FRAMES', () => {
  it('BOY_IDLE_FRAMES lists frames 0 and 1', () => {
    expect(BOY_IDLE_FRAMES.idle).toEqual([0, 1]);
  });
});

describe('boyIdleFrames', () => {
  it('boyIdleFrames frame 1 is frame 0 shifted up by BREATH', () => {
    const frames = boyIdleFrames();
    expect(frames.length).toBe(2);
    expect(serializeGrid(frames[1])).toBe(serializeGrid(shiftBreath(frames[0])));
  });

  it('idle frames differ when serialized', () => {
    const frames = boyIdleFrames();
    expect(serializeGrid(frames[0])).not.toBe(serializeGrid(frames[1]));
  });

  it('idle colours come only from PALETTE_RAMPS', () => {
    const allowed = paletteRgbSet();
    const frames = boyIdleFrames();
    for (const frame of frames) {
      const img = gridToRgba(frame);
      for (let i = 0; i < img.width * img.height; i++) {
        const o = i * 4;
        const alpha = img.data[o + 3];
        if (alpha <= 0) continue;
        const rgb = `${img.data[o]},${img.data[o + 1]},${img.data[o + 2]}`;
        expect(allowed.has(rgb), `colour ${rgb} at pixel ${i} is not in PALETTE_RAMPS`).toBe(true);
      }
    }
  });
});
