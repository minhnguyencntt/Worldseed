import { describe, it, expect } from 'vitest';
import { PALETTE } from '../src/lib/palette';
import { TRANSPARENT_INDEX } from '../src/lib/gridToRgba';
import { rampIndex } from '../src/art/draw';
import { FURNITURE_SOURCES } from '../src/art/roomFurniture';
import { ROOM_ART_SIZES } from '../src/art/roomSizes';

function sourceGrid(id: string) {
  const source = FURNITURE_SOURCES.find((s) => s.id === id);
  if (!source) throw new Error(`missing furniture source ${id}`);
  return source.frames[0];
}

// Opaque means any non-background index; the outline colour is indigo step 0, which
// shares index 0 with TRANSPARENT_INDEX, so the scan starts just inside the outline.
function firstOpaque(row: number[]): number {
  const idx = row.find((v) => v !== TRANSPARENT_INDEX);
  if (idx === undefined) throw new Error('row has no opaque pixel');
  return idx;
}

function lastOpaque(row: number[]): number {
  for (let x = row.length - 1; x >= 0; x--) {
    if (row[x] !== TRANSPARENT_INDEX) return row[x];
  }
  throw new Error('row has no opaque pixel');
}

describe('furniture grid sizes', () => {
  it.each(FURNITURE_SOURCES.map((s) => s.id))(
    'builds %s as a single frame whose grid matches its ROOM_ART_SIZES entry',
    (id) => {
      const key = id.replace(/^room\//, '') as keyof typeof ROOM_ART_SIZES;
      const size = ROOM_ART_SIZES[key];
      const source = FURNITURE_SOURCES.find((s) => s.id === id)!;

      expect(source.frames.length).toBe(1);
      const grid = source.frames[0];
      expect(grid.length, `${id} height`).toBe(size.height);
      for (const row of grid) {
        expect(row.length, `${id} width`).toBe(size.width);
      }
    },
  );
});

describe('furniture sources are lit from the top left', () => {
  it.each(['room/bed', 'room/bookshelf', 'room/desk'])(
    '%s has a lighter left-edge mid-row pixel than its right-edge mid-row pixel',
    (id) => {
      const grid = sourceGrid(id);
      const midRow = grid[Math.floor(grid.length / 2)];
      const left = firstOpaque(midRow);
      const right = lastOpaque(midRow);

      expect(left, `${id} left-edge index`).toBeLessThan(PALETTE.length);
      expect(right, `${id} right-edge index`).toBeLessThan(PALETTE.length);

      // Same material ramp on both edges, so the ramp step decides lightness.
      expect(Math.floor(left / 6), `${id} edges share one ramp`).toBe(Math.floor(right / 6));
      expect(left % 6, `${id} left step lighter than right step`).toBeGreaterThan(right % 6);
      expect(left).toBeGreaterThan(right);
    },
  );

  it('bed left edge uses wood step 4 and right edge uses wood step 2', () => {
    const midRow = sourceGrid('room/bed')[20];
    expect(firstOpaque(midRow)).toBe(rampIndex('wood', 4));
    expect(lastOpaque(midRow)).toBe(rampIndex('wood', 2));
  });
});
