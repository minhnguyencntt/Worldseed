import { describe, it, expect } from 'vitest';
import { PALETTE } from '../src/lib/palette';
import { gridToRgba } from '../src/lib/gridToRgba';
import { rampIndex } from '../src/art/draw';
import { BACKGROUND_SOURCES, BACKGROUND_REGION_ROWS } from '../src/art/roomBackground';
import { ROOM_ART_SIZES } from '../src/art/roomSizes';

const PALETTE_RGB = new Set(
  PALETTE.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',')),
);

function sourceGrid(id: string) {
  const source = BACKGROUND_SOURCES.find((s) => s.id === id);
  if (!source) throw new Error(`missing background source ${id}`);
  return source.frames[0];
}

describe('room background grid sizes', () => {
  it.each(BACKGROUND_SOURCES.map((s) => s.id))(
    'builds %s as a single frame whose grid matches its ROOM_ART_SIZES entry',
    (id) => {
      const key = id.replace(/^room\//, '') as keyof typeof ROOM_ART_SIZES;
      const size = ROOM_ART_SIZES[key];
      const source = BACKGROUND_SOURCES.find((s) => s.id === id)!;

      expect(source.frames.length).toBe(1);
      const grid = source.frames[0];
      expect(grid.length).toBe(size.height);
      for (const row of grid) {
        expect(row.length).toBe(size.width);
      }
    },
  );
});

describe('background keeps size and distinct rows', () => {
  it('keeps the room grid at its ROOM_ART_SIZES size', () => {
    for (const source of BACKGROUND_SOURCES) {
      const key = source.id.replace(/^room\//, '') as keyof typeof ROOM_ART_SIZES;
      const size = ROOM_ART_SIZES[key];
      const grid = source.frames[0];
      expect(grid.length, `${source.id} height`).toBe(size.height);
      for (const row of grid) {
        expect(row.length, `${source.id} width`).toBe(size.width);
      }
    }
  });
});

describe('room background palette use', () => {
  it.each(BACKGROUND_SOURCES.map((s) => s.id))(
    'uses only PALETTE colours and at least three distinct indices in %s',
    (id) => {
      const image = gridToRgba(sourceGrid(id), PALETTE);
      const colours = new Set<string>();
      const indices = new Set<number>();
      for (let o = 0; o < image.data.length; o += 4) {
        colours.add(`${image.data[o]},${image.data[o + 1]},${image.data[o + 2]}`);
      }
      for (const row of sourceGrid(id)) {
        for (const idx of row) indices.add(idx);
      }

      for (const rgb of colours) {
        expect(PALETTE_RGB.has(rgb)).toBe(true);
      }
      expect(indices.size).toBeGreaterThanOrEqual(3);
    },
  );

  it('wall grid contains both plum step 2 and plum step 3', () => {
    const indices = new Set(sourceGrid('room/wall').flat());
    expect(indices.has(rampIndex('plum', 2))).toBe(true);
    expect(indices.has(rampIndex('plum', 3))).toBe(true);
  });

  it('wainscot grid contains a wood ramp index', () => {
    const woodIndices = new Set([0, 1, 2, 3, 4, 5].map((step) => rampIndex('wood', step)));
    const indices = sourceGrid('room/wainscot').flat();
    expect(indices.some((idx) => woodIndices.has(idx))).toBe(true);
  });

  it('window grid contains moon step 5 and a brass ramp index', () => {
    const indices = new Set(sourceGrid('room/window').flat());
    const brassIndices = [0, 1, 2, 3, 4, 5].map((step) => rampIndex('brass', step));
    expect(indices.has(rampIndex('moon', 5))).toBe(true);
    expect(brassIndices.some((idx) => indices.has(idx))).toBe(true);
  });
});

describe('room background regions shade', () => {
  it.each(['wall', 'wainscot', 'floor', 'rug'] as const)(
    'Given the %s region, when its rows are counted, then it uses at least three distinct palette indices',
    (region) => {
      const grid = sourceGrid(`room/${region}`);
      const { y0, y1 } = BACKGROUND_REGION_ROWS[region];
      const indices = new Set<number>();
      for (let y = y0; y < y1; y++) {
        for (const idx of grid[y]) indices.add(idx);
      }
      expect(indices.size, `${region} distinct indices`).toBeGreaterThanOrEqual(3);
    },
  );
});

describe('room background wall light direction', () => {
  it('wall is lighter on the window side: mean ramp index of the left quarter is greater than the right quarter', () => {
    const grid = sourceGrid('room/wall');
    const width = grid[0].length;
    const quarter = Math.floor(width / 4);
    const left: number[] = [];
    const right: number[] = [];
    for (const row of grid) {
      for (let x = 0; x < quarter; x++) left.push(row[x]);
      for (let x = width - quarter; x < width; x++) right.push(row[x]);
    }
    const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
    expect(mean(left), 'left wall mean ramp index').toBeGreaterThan(mean(right));
  });
});

describe('room background ids and sizes', () => {
  it('keeps each BACKGROUND_SOURCES id and grid size equal to its ROOM_ART_SIZES entry', () => {
    for (const source of BACKGROUND_SOURCES) {
      const key = source.id.replace(/^room\//, '') as keyof typeof ROOM_ART_SIZES;
      const size = ROOM_ART_SIZES[key];
      expect(size, `${source.id} has a ROOM_ART_SIZES entry`).toBeDefined();
      const grid = source.frames[0];
      expect({ id: source.id, width: grid[0].length, height: grid.length }).toEqual({
        id: `room/${key}`,
        width: size.width,
        height: size.height,
      });
    }
  });
});
