import { describe, it, expect } from 'vitest';
import { PALETTE } from '../src/lib/palette';
import { TRANSPARENT_INDEX, gridToRgba } from '../src/lib/gridToRgba';
import { rampIndex } from '../src/art/draw';
import { FURNITURE_SOURCES } from '../src/art/roomFurniture';
import { ROOM_ART_SIZES } from '../src/art/roomSizes';
import { ART_SOURCES } from '../src/art/sources';

// Opaque dark outline index used by the bed, bookshelf and desk sprites (REQ-284).
const FURNITURE_OUTLINE = rampIndex('hoodie', 0);

function sourceGrid(id: string) {
  const source = FURNITURE_SOURCES.find((s) => s.id === id);
  if (!source) throw new Error(`missing furniture source ${id}`);
  return source.frames[0];
}

// The 1 px outline ring is opaque now, so the scans skip the ring and start inside it.
function firstOpaque(row: number[]): number {
  const idx = row.slice(1, -1).find((v) => v !== TRANSPARENT_INDEX);
  if (idx === undefined) throw new Error('row has no opaque pixel');
  return idx;
}

function lastOpaque(row: number[]): number {
  const inner = row.slice(1, -1);
  for (let x = inner.length - 1; x >= 0; x--) {
    if (inner[x] !== TRANSPARENT_INDEX) return inner[x];
  }
  throw new Error('row has no opaque pixel');
}

// Asserts the 1 px outline ring of a large furniture sprite (REQ-284): every ring cell
// except the 4 corners is the opaque dark outline index and renders with alpha 255,
// and the 4 corners stay TRANSPARENT_INDEX and render with alpha 0.
function expectOpaqueOutlineRing(id: string, grid: number[][]) {
  const h = grid.length;
  const w = grid[0].length;
  const img = gridToRgba(grid);
  const alphaAt = (x: number, y: number) => img.data[(y * img.width + x) * 4 + 3];

  const ring: [number, number][] = [];
  for (let x = 1; x < w - 1; x++) {
    ring.push([x, 0], [x, h - 1]);
  }
  for (let y = 1; y < h - 1; y++) {
    ring.push([0, y], [w - 1, y]);
  }
  for (const [x, y] of ring) {
    expect(grid[y][x], `${id} outline index at (${x},${y})`).toBe(FURNITURE_OUTLINE);
    expect(grid[y][x], `${id} outline is opaque at (${x},${y})`).not.toBe(TRANSPARENT_INDEX);
    expect(alphaAt(x, y), `${id} outline alpha at (${x},${y})`).toBe(255);
  }

  for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) {
    expect(grid[y][x], `${id} corner index at (${x},${y})`).toBe(TRANSPARENT_INDEX);
    expect(alphaAt(x, y), `${id} corner alpha at (${x},${y})`).toBe(0);
  }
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
  it('bookshelf has an opaque dark outline ring, 3+ shades, lit top-left, transparent corners, keeps size', () => {
    const id = 'room/bookshelf';
    const size = ROOM_ART_SIZES.bookshelf;
    const grid = sourceGrid(id);
    const h = grid.length;
    const w = grid[0].length;

    // Size and id: the grid matches the ROOM_ART_SIZES entry for the bookshelf.
    expect(w, `${id} width`).toBe(size.width);
    expect(h, `${id} height`).toBe(size.height);

    // Opaque outline ring, transparent corners (REQ-284).
    expectOpaqueOutlineRing(id, grid);

    // The ring just inside is opaque.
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
  it('desk has an opaque dark outline ring, 3+ shades, lit top-left, transparent corners, keeps size', () => {
    const id = 'room/desk';
    const size = ROOM_ART_SIZES.desk;
    const grid = sourceGrid(id);
    const h = grid.length;
    const w = grid[0].length;

    // Size and id: the grid matches the ROOM_ART_SIZES entry for the desk.
    expect(w, `${id} width`).toBe(size.width);
    expect(h, `${id} height`).toBe(size.height);

    // Opaque outline ring, transparent corners (REQ-284).
    expectOpaqueOutlineRing(id, grid);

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
  it('bed has an opaque dark outline ring, 3+ shades, lit top-left, transparent corners, keeps size', () => {
    const id = 'room/bed';
    const size = ROOM_ART_SIZES.bed;
    const grid = sourceGrid(id);
    const h = grid.length;
    const w = grid[0].length;

    // Size and id: the grid matches the ROOM_ART_SIZES entry for the bed.
    expect(w, `${id} width`).toBe(size.width);
    expect(h, `${id} height`).toBe(size.height);

    // Opaque outline ring, transparent corners (REQ-284).
    expectOpaqueOutlineRing(id, grid);

    // The ring just inside is opaque.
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

describe('computer, lamp, plant, poster pixels', () => {
  const ids = ['room/computer', 'room/lamp', 'room/plant', 'room/poster'];

  // Ramp index and ramp step of a palette index (6 steps per ramp, see rampIndex).
  const rampOf = (v: number) => Math.floor(v / 6);
  const stepOf = (v: number) => v % 6;

  // Opaque, non-outline palette indices of a row or column, in order.
  const innerOpaque = (values: number[]) =>
    values.filter((v) => v !== TRANSPARENT_INDEX && v !== FURNITURE_OUTLINE);

  it.each(ids)('%s grid has the same width and height as its ROOM_ART_SIZES entry', (id) => {
    const key = id.replace(/^room\//, '') as keyof typeof ROOM_ART_SIZES;
    const size = ROOM_ART_SIZES[key];
    const grid = sourceGrid(id);
    expect(grid.length, `${id} height`).toBe(size.height);
    for (const row of grid) {
      expect(row.length, `${id} width`).toBe(size.width);
    }
  });

  it.each(ids)('%s has TRANSPARENT_INDEX and alpha 0 at all 4 corners', (id) => {
    const grid = sourceGrid(id);
    const h = grid.length;
    const w = grid[0].length;
    const img = gridToRgba(grid);
    const alphaAt = (x: number, y: number) => img.data[(y * img.width + x) * 4 + 3];
    for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) {
      expect(grid[y][x], `${id} corner index at (${x},${y})`).toBe(TRANSPARENT_INDEX);
      expect(alphaAt(x, y), `${id} corner alpha at (${x},${y})`).toBe(0);
    }
  });

  it.each(ids)(
    '%s has FURNITURE_OUTLINE on every opaque pixel that is on the edge or next to a transparent pixel',
    (id) => {
      const grid = sourceGrid(id);
      const h = grid.length;
      const w = grid[0].length;
      const isTransparent = (x: number, y: number) =>
        x < 0 || y < 0 || x >= w || y >= h || grid[y][x] === TRANSPARENT_INDEX;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (grid[y][x] === TRANSPARENT_INDEX) continue;
          const onEdge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
          const nearTransparent =
            isTransparent(x - 1, y) || isTransparent(x + 1, y) ||
            isTransparent(x, y - 1) || isTransparent(x, y + 1);
          if (onEdge || nearTransparent) {
            expect(grid[y][x], `${id} edge/outline index at (${x},${y})`).toBe(FURNITURE_OUTLINE);
          }
        }
      }
    },
  );

  it.each(ids)('%s has at least 3 distinct opaque shades other than the outline index', (id) => {
    const grid = sourceGrid(id);
    const shades = new Set<number>();
    for (const row of grid) {
      for (const v of innerOpaque(row)) shades.add(v);
    }
    expect(shades.size, `${id} distinct non-outline shades`).toBeGreaterThanOrEqual(3);
  });

  it.each(ids)(
    '%s is lit from the top-left: on some row the left body pixel is lighter than the right, and on some column the top is lighter than the bottom',
    (id) => {
      const grid = sourceGrid(id);
      const w = grid[0].length;

      const rowLit = grid.some((row) => {
        const shades = innerOpaque(row);
        if (shades.length < 2) return false;
        const left = shades[0];
        const right = shades[shades.length - 1];
        return rampOf(left) === rampOf(right) && stepOf(left) > stepOf(right);
      });
      expect(rowLit, `${id} some row is lit from the left`).toBe(true);

      const columnLit = Array.from({ length: w }, (_, x) => grid.map((row) => row[x])).some((col) => {
        const shades = innerOpaque(col);
        if (shades.length < 2) return false;
        const top = shades[0];
        const bottom = shades[shades.length - 1];
        return rampOf(top) === rampOf(bottom) && stepOf(top) > stepOf(bottom);
      });
      expect(columnLit, `${id} some column is lit from the top`).toBe(true);
    },
  );
});

describe('window sprite (REQ-286)', () => {
  const id = 'room/window';
  const size = ROOM_ART_SIZES.window;

  // Glass panes are drawn with the moon ramp (see windowGrid in src/art/roomFurniture.ts).
  const MOON_INDICES = [0, 1, 2, 3, 4, 5].map((step) => rampIndex('moon', step));

  it('corners_transparent: the window has alpha 0 at all 4 corners', () => {
    const grid = sourceGrid(id);
    const h = grid.length;
    const w = grid[0].length;
    const img = gridToRgba(grid);
    const alphaAt = (x: number, y: number) => img.data[(y * img.width + x) * 4 + 3];
    for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) {
      expect(grid[y][x], `${id} corner index at (${x},${y})`).toBe(TRANSPARENT_INDEX);
      expect(alphaAt(x, y), `${id} corner alpha at (${x},${y})`).toBe(0);
    }
  });

  it('size_matches_room_art_sizes: the grid width and height equal the ROOM_ART_SIZES window entry', () => {
    const grid = sourceGrid(id);
    expect(grid.length, `${id} height`).toBe(size.height);
    for (const row of grid) {
      expect(row.length, `${id} width`).toBe(size.width);
    }
  });

  it('three_shades_and_outline: the window has a 1 px FURNITURE_OUTLINE ring and at least 3 distinct palette shades', () => {
    const grid = sourceGrid(id);
    const h = grid.length;
    const w = grid[0].length;

    // Ring: every non-corner edge cell is the furniture outline index.
    for (let x = 1; x < w - 1; x++) {
      expect(grid[0][x], `${id} top ring at (${x},0)`).toBe(FURNITURE_OUTLINE);
      expect(grid[h - 1][x], `${id} bottom ring at (${x},${h - 1})`).toBe(FURNITURE_OUTLINE);
    }
    for (let y = 1; y < h - 1; y++) {
      expect(grid[y][0], `${id} left ring at (0,${y})`).toBe(FURNITURE_OUTLINE);
      expect(grid[y][w - 1], `${id} right ring at (${w - 1},${y})`).toBe(FURNITURE_OUTLINE);
    }

    // At least 3 distinct non-transparent indices, all inside PALETTE.
    const opaque = new Set<number>();
    for (const row of grid) for (const v of row) if (v !== TRANSPARENT_INDEX) opaque.add(v);
    expect(opaque.size, `${id} distinct opaque indices`).toBeGreaterThanOrEqual(3);
    for (const v of opaque) {
      expect(v, `${id} index ${v} maps into PALETTE`).toBeLessThan(PALETTE.length);
    }
  });

  it('lightest_glass_top_left: the lightest glass index sits only in the top-left quadrant', () => {
    const grid = sourceGrid(id);
    const h = grid.length;
    const w = grid[0].length;

    // Collect every glass pixel (moon ramp) with its position.
    const glass: { x: number; y: number; idx: number }[] = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = grid[y][x];
        if (MOON_INDICES.includes(idx)) glass.push({ x, y, idx });
      }
    }
    expect(glass.length, `${id} has glass pixels`).toBeGreaterThan(0);

    // Lightest glass = highest ramp index among glass pixels.
    const lightest = Math.max(...glass.map((p) => p.idx));
    const lightestPixels = glass.filter((p) => p.idx === lightest);
    expect(lightestPixels.length, `${id} lightest glass occurs`).toBeGreaterThan(0);
    for (const { x, y } of lightestPixels) {
      expect(x, `${id} lightest glass x at (${x},${y}) is in the left half`).toBeLessThan(w / 2);
      expect(y, `${id} lightest glass y at (${x},${y}) is in the top half`).toBeLessThan(h / 2);
    }
  });
});

describe('door and secret door sprites (REQ-287)', () => {
  // Both sprites are looked up in ART_SOURCES so the test covers the grids the game loads.
  // The secret door has no ROOM_ART_SIZES entry, so its size is the 32x64 pinned by sceneArtSources.
  // Its horizontal seams sit on rows 16, 32 and 48, so the left/right comparison uses row 24.
  const cases = [
    { id: 'room/door', size: ROOM_ART_SIZES.door, midRow: 40 },
    { id: 'objects/secret-door-open', size: { width: 32, height: 64 }, midRow: 24 },
  ];

  function artGrid(id: string): number[][] {
    const source = ART_SOURCES.find((s) => s.id === id);
    if (!source) throw new Error(`missing art source ${id}`);
    return source.frames[0];
  }

  it.each(cases)('$id is one frame whose size matches its declared size', ({ id, size }) => {
    const source = ART_SOURCES.find((s) => s.id === id)!;
    expect(source.frames.length, `${id} frame count`).toBe(1);
    const grid = artGrid(id);
    expect(grid.length, `${id} height`).toBe(size.height);
    for (const row of grid) {
      expect(row.length, `${id} width`).toBe(size.width);
    }
  });

  it.each(cases)('$id has alpha 0 at all 4 corners', ({ id }) => {
    const grid = artGrid(id);
    const h = grid.length;
    const w = grid[0].length;
    const img = gridToRgba(grid);
    const alphaAt = (x: number, y: number) => img.data[(y * img.width + x) * 4 + 3];
    for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) {
      expect(grid[y][x], `${id} corner index at (${x},${y})`).toBe(TRANSPARENT_INDEX);
      expect(alphaAt(x, y), `${id} corner alpha at (${x},${y})`).toBe(0);
    }
  });

  it.each(cases)('$id has an opaque FURNITURE_OUTLINE ring with clear corners', ({ id }) => {
    expectOpaqueOutlineRing(id, artGrid(id));
  });

  it.each(cases)('$id uses at least 3 distinct opaque palette shades', ({ id }) => {
    const grid = artGrid(id);
    const opaque = new Set<number>();
    for (const row of grid) for (const v of row) if (v !== TRANSPARENT_INDEX) opaque.add(v);
    expect(opaque.size, `${id} distinct opaque indices`).toBeGreaterThanOrEqual(3);
    for (const v of opaque) {
      expect(v, `${id} index ${v} maps into PALETTE`).toBeLessThan(PALETTE.length);
    }
  });

  it.each(cases)('$id is lit from the left: left body pixel is lighter than right body pixel on the same row', ({ id, midRow }) => {
    const grid = artGrid(id);
    const w = grid[0].length;
    const left = grid[midRow][1];
    const right = grid[midRow][w - 2];
    expect(left, `${id} left body pixel is opaque`).not.toBe(TRANSPARENT_INDEX);
    expect(right, `${id} right body pixel is opaque`).not.toBe(TRANSPARENT_INDEX);
    expect(Math.floor(left / 6), `${id} left and right body pixels share one ramp`).toBe(Math.floor(right / 6));
    expect(left % 6, `${id} left body step lighter than right body step`).toBeGreaterThan(right % 6);
    expect(left).toBeGreaterThan(right);
  });
});
