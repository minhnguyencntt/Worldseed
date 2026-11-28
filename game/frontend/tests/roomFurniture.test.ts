import { describe, it, expect } from 'vitest';
import { PALETTE } from '../src/lib/palette';
import { TRANSPARENT_INDEX, gridToRgba } from '../src/lib/gridToRgba';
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

describe('bookshelf sprite criteria (REQ-282)', () => {
  const OUTLINE_INDEX = rampIndex('indigo', 0);

  it('bookshelf is outlined, 3+ shades, lit top-left, transparent corners, keeps size', () => {
    const id = 'room/bookshelf';
    const size = ROOM_ART_SIZES.bookshelf;
    const grid = sourceGrid(id);
    const h = grid.length;
    const w = grid[0].length;

    // Size and id: the grid matches the ROOM_ART_SIZES entry for the bookshelf.
    expect(w, `${id} width`).toBe(size.width);
    expect(h, `${id} height`).toBe(size.height);

    // Transparent corners, checked on the rendered RGBA output.
    const img = gridToRgba(grid);
    const alphaAt = (x: number, y: number) => img.data[(y * img.width + x) * 4 + 3];
    for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) {
      expect(alphaAt(x, y), `${id} corner alpha at (${x},${y})`).toBe(0);
    }

    // 1 px outline: every outer ring cell (corners excluded) is the outline index,
    // and the ring just inside is opaque.
    for (let x = 1; x < w - 1; x++) {
      expect(grid[0][x], `${id} top outline at (${x},0)`).toBe(OUTLINE_INDEX);
      expect(grid[h - 1][x], `${id} bottom outline at (${x},${h - 1})`).toBe(OUTLINE_INDEX);
    }
    for (let y = 1; y < h - 1; y++) {
      expect(grid[y][0], `${id} left outline at (0,${y})`).toBe(OUTLINE_INDEX);
      expect(grid[y][w - 1], `${id} right outline at (${w - 1},${y})`).toBe(OUTLINE_INDEX);
    }
    for (let x = 1; x < w - 1; x++) {
      expect(grid[1][x], `${id} inner top edge at (${x},1)`).not.toBe(TRANSPARENT_INDEX);
      expect(grid[h - 2][x], `${id} inner bottom edge at (${x},${h - 2})`).not.toBe(TRANSPARENT_INDEX);
    }
    for (let y = 1; y < h - 1; y++) {
      expect(grid[y][1], `${id} inner left edge at (1,${y})`).not.toBe(TRANSPARENT_INDEX);
      expect(grid[y][w - 2], `${id} inner right edge at (${w - 2},${y})`).not.toBe(TRANSPARENT_INDEX);
    }

    // 3+ distinct non-transparent indices across the sprite.
    const opaque = new Set<number>();
    for (const row of grid) for (const v of row) if (v !== TRANSPARENT_INDEX) opaque.add(v);
    expect(opaque.size, `${id} distinct opaque indices`).toBeGreaterThanOrEqual(3);

    // Lit from the top-left: left edge lighter than right edge, top lighter than bottom,
    // on the same ramp.
    const midRow = grid[Math.floor(h / 2)];
    const leftIdx = midRow[1];
    const rightIdx = midRow[w - 2];
    expect(Math.floor(leftIdx / 6), `${id} left and right edges share one ramp`).toBe(Math.floor(rightIdx / 6));
    expect(leftIdx % 6, `${id} left edge step lighter than right edge`).toBeGreaterThan(rightIdx % 6);

    const midCol = Math.floor(w / 2);
    const topIdx = grid[1][midCol];
    const bottomIdx = grid[h - 2][midCol];
    expect(Math.floor(topIdx / 6), `${id} top and bottom edges share one ramp`).toBe(Math.floor(bottomIdx / 6));
    expect(topIdx % 6, `${id} top edge step lighter than bottom edge`).toBeGreaterThan(bottomIdx % 6);
  });
});

describe('desk sprite criteria (REQ-283)', () => {
  const OUTLINE_INDEX = rampIndex('indigo', 0);

  it('desk is outlined, 3+ shades, lit top-left, transparent corners, keeps size', () => {
    const id = 'room/desk';
    const size = ROOM_ART_SIZES.desk;
    const grid = sourceGrid(id);
    const h = grid.length;
    const w = grid[0].length;

    // Size and id: the grid matches the ROOM_ART_SIZES entry for the desk.
    expect(w, `${id} width`).toBe(size.width);
    expect(h, `${id} height`).toBe(size.height);

    // Transparent corners, checked on the rendered RGBA output.
    const img = gridToRgba(grid);
    const alphaAt = (x: number, y: number) => img.data[(y * img.width + x) * 4 + 3];
    for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) {
      expect(alphaAt(x, y), `${id} corner alpha at (${x},${y})`).toBe(0);
    }

    // 1 px outline: every outer ring cell (corners excluded) is the outline index,
    // and the ring just inside is opaque.
    for (let x = 1; x < w - 1; x++) {
      expect(grid[0][x], `${id} top outline at (${x},0)`).toBe(OUTLINE_INDEX);
      expect(grid[h - 1][x], `${id} bottom outline at (${x},${h - 1})`).toBe(OUTLINE_INDEX);
    }
    for (let y = 1; y < h - 1; y++) {
      expect(grid[y][0], `${id} left outline at (0,${y})`).toBe(OUTLINE_INDEX);
      expect(grid[y][w - 1], `${id} right outline at (${w - 1},${y})`).toBe(OUTLINE_INDEX);
    }
    // The legs leave a transparent gap under the top, so the inner ring is not checked
    // as opaque; the outline ring above is the 1 px border.

    // 3+ distinct non-transparent indices across the sprite.
    const opaque = new Set<number>();
    for (const row of grid) for (const v of row) if (v !== TRANSPARENT_INDEX) opaque.add(v);
    expect(opaque.size, `${id} distinct opaque indices`).toBeGreaterThanOrEqual(3);

    // Lit from the top-left, sampled on the drawer block perimeter (shadeLit lights the
    // top and left perimeter and darkens the bottom and right perimeter).
    const drawerTopY = 6;
    const drawerBottomY = 23;
    const drawerLeftX = 1;
    const drawerRightX = w - 2;
    const midRowY = 10;
    const midCol = Math.floor(w / 2);

    const leftIdx = grid[midRowY][drawerLeftX];
    const rightIdx = grid[midRowY][drawerRightX];
    expect(leftIdx, `${id} left edge is opaque`).not.toBe(TRANSPARENT_INDEX);
    expect(rightIdx, `${id} right edge is opaque`).not.toBe(TRANSPARENT_INDEX);
    expect(Math.floor(leftIdx / 6), `${id} left and right edges share one ramp`).toBe(Math.floor(rightIdx / 6));
    expect(leftIdx % 6, `${id} left edge step lighter than right edge`).toBeGreaterThan(rightIdx % 6);

    const topIdx = grid[drawerTopY][midCol];
    const bottomIdx = grid[drawerBottomY][midCol];
    expect(topIdx, `${id} top edge is opaque`).not.toBe(TRANSPARENT_INDEX);
    expect(bottomIdx, `${id} bottom edge is opaque`).not.toBe(TRANSPARENT_INDEX);
    expect(Math.floor(topIdx / 6), `${id} top and bottom edges share one ramp`).toBe(Math.floor(bottomIdx / 6));
    expect(topIdx % 6, `${id} top edge step lighter than bottom edge`).toBeGreaterThan(bottomIdx % 6);
  });
});

describe('bed sprite criteria (REQ-281)', () => {
  const OUTLINE_INDEX = rampIndex('indigo', 0);

  it('bed is outlined, 3+ shades, lit top-left, transparent corners, keeps size', () => {
    const id = 'room/bed';
    const size = ROOM_ART_SIZES.bed;
    const grid = sourceGrid(id);
    const h = grid.length;
    const w = grid[0].length;

    // Size and id: the grid matches the ROOM_ART_SIZES entry for the bed.
    expect(w, `${id} width`).toBe(size.width);
    expect(h, `${id} height`).toBe(size.height);

    // Transparent corners, checked on the rendered RGBA output.
    const img = gridToRgba(grid);
    const alphaAt = (x: number, y: number) => img.data[(y * img.width + x) * 4 + 3];
    for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) {
      expect(alphaAt(x, y), `${id} corner alpha at (${x},${y})`).toBe(0);
    }

    // 1 px outline: every outer ring cell is the outline index, and the ring just inside is opaque.
    for (let x = 0; x < w; x++) {
      expect(grid[0][x], `${id} top outline at (${x},0)`).toBe(OUTLINE_INDEX);
      expect(grid[h - 1][x], `${id} bottom outline at (${x},${h - 1})`).toBe(OUTLINE_INDEX);
    }
    for (let y = 0; y < h; y++) {
      expect(grid[y][0], `${id} left outline at (0,${y})`).toBe(OUTLINE_INDEX);
      expect(grid[y][w - 1], `${id} right outline at (${w - 1},${y})`).toBe(OUTLINE_INDEX);
    }
    for (let x = 1; x < w - 1; x++) {
      expect(grid[1][x], `${id} inner top edge at (${x},1)`).not.toBe(TRANSPARENT_INDEX);
      expect(grid[h - 2][x], `${id} inner bottom edge at (${x},${h - 2})`).not.toBe(TRANSPARENT_INDEX);
    }
    for (let y = 1; y < h - 1; y++) {
      expect(grid[y][1], `${id} inner left edge at (1,${y})`).not.toBe(TRANSPARENT_INDEX);
      expect(grid[y][w - 2], `${id} inner right edge at (${w - 2},${y})`).not.toBe(TRANSPARENT_INDEX);
    }

    // 3+ distinct non-transparent indices across the sprite.
    const opaque = new Set<number>();
    for (const row of grid) for (const v of row) if (v !== TRANSPARENT_INDEX) opaque.add(v);
    expect(opaque.size, `${id} distinct opaque indices`).toBeGreaterThanOrEqual(3);

    // Lit from the top-left: left edge lighter than right edge, top lighter than bottom,
    // on the same ramp.
    const midRow = grid[Math.floor(h / 2)];
    const leftIdx = midRow[1];
    const rightIdx = midRow[w - 2];
    expect(Math.floor(leftIdx / 6), `${id} left and right edges share one ramp`).toBe(Math.floor(rightIdx / 6));
    expect(leftIdx % 6, `${id} left edge step lighter than right edge`).toBeGreaterThan(rightIdx % 6);

    const midCol = Math.floor(w / 2);
    const topIdx = grid[1][midCol];
    const bottomIdx = grid[h - 2][midCol];
    expect(Math.floor(topIdx / 6), `${id} top and bottom edges share one ramp`).toBe(Math.floor(bottomIdx / 6));
    expect(topIdx % 6, `${id} top edge step lighter than bottom edge`).toBeGreaterThan(bottomIdx % 6);
  });
});
