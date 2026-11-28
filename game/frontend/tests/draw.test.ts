import { describe, expect, it } from 'vitest';
import { ROOM_LIGHT, createGrid, fillRect, rampIndex, shadeLit } from '../src/art/draw';
import { TRANSPARENT_INDEX } from '../src/lib/gridToRgba';

const BASE = rampIndex('moon', 3);
const LIGHTER = rampIndex('moon', 4);
const DARKER = rampIndex('moon', 2);

function copyGrid(g: number[][]): number[][] {
  return g.map((row) => [...row]);
}

describe('shadeLit', () => {
  it('shadeLit lightens top-left and darkens bottom-right edges', () => {
    // Given a 10x10 grid with a 6x6 mid-ramp rect at (2,2)
    const grid = createGrid(10, 10, TRANSPARENT_INDEX);
    fillRect(grid, 2, 2, 6, 6, BASE);

    // When shadeLit is applied to that rect
    shadeLit(grid, 2, 2, 6, 6);

    // Then top and left edges are one step lighter
    expect(grid[2][3]).toBe(LIGHTER);
    expect(grid[3][2]).toBe(LIGHTER);
    // And bottom and right edges are one step darker
    expect(grid[7][5]).toBe(DARKER);
    expect(grid[5][7]).toBe(DARKER);
    // And the interior pixel is unchanged
    expect(grid[4][4]).toBe(BASE);
  });

  it('shadeLit leaves pixels outside the rect unchanged', () => {
    // Given a 10x10 grid filled with a mid-ramp index
    const grid = createGrid(10, 10, BASE);
    const snapshot = copyGrid(grid);

    // When shadeLit is applied to an inner 6x6 rect at (2,2)
    shadeLit(grid, 2, 2, 6, 6);

    // Then every pixel outside the rect equals the snapshot
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 10; x++) {
        const inside = x >= 2 && x < 8 && y >= 2 && y < 8;
        if (!inside) {
          expect(grid[y][x], `pixel (${x},${y}) outside rect`).toBe(snapshot[y][x]);
        }
      }
    }
  });

  it('shadeLit leaves transparent edge pixels unchanged', () => {
    // Given a 6x6 rect whose top-left edge pixel is transparent
    const grid = createGrid(8, 8, BASE);
    fillRect(grid, 1, 1, 6, 6, BASE);
    grid[1][1] = TRANSPARENT_INDEX;
    grid[6][6] = TRANSPARENT_INDEX;

    // When shadeLit is applied to that rect
    shadeLit(grid, 1, 1, 6, 6);

    // Then the transparent pixels stay transparent
    expect(grid[1][1]).toBe(TRANSPARENT_INDEX);
    expect(grid[6][6]).toBe(TRANSPARENT_INDEX);
  });

  it('ROOM_LIGHT points to the top left', () => {
    // Given the exported room light direction
    // Then dx and dy are both negative
    expect(ROOM_LIGHT.dx).toBeLessThan(0);
    expect(ROOM_LIGHT.dy).toBeLessThan(0);
  });
});
