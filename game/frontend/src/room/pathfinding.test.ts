import { describe, expect, it } from 'vitest';
import { createGrid, findPath, isFree, nearestFreeCell } from './pathfinding';

// API under test:
//   createGrid(cols, rows, blockedCells: {x,y}[]) -> grid
//   isFree(grid, cell) -> boolean (false outside the grid)
//   findPath(grid, start, target) -> cells from start to target (start may be
//     included or not), or null / [] when the target is unreachable
//   nearestFreeCell(grid, cell) -> nearest free cell (cell itself when free), or null

type Cell = { x: number; y: number };

const wall = (x: number, ys: number[]): Cell[] => ys.map((y) => ({ x, y }));

/** Path as a full route that begins at start, whether or not start was returned. */
function route(path: Cell[] | null, start: Cell): Cell[] {
  expect(path).not.toBeNull();
  const p = path as Cell[];
  expect(p.length).toBeGreaterThan(0);
  return p[0].x === start.x && p[0].y === start.y ? p : [start, ...p];
}

const unreachable = (path: Cell[] | null) => path === null || path.length === 0;

describe('findPath', () => {
  it('walks a straight line on an open grid', () => {
    const grid = createGrid(6, 3, []);
    const start = { x: 0, y: 1 };
    const target = { x: 5, y: 1 };
    const r = route(findPath(grid, start, target), start);
    expect(r[r.length - 1]).toEqual(target);
    expect(r.length).toBe(6);
    for (const c of r) expect(c.y).toBe(1);
  });

  it('detours around a wall through the gap', () => {
    const grid = createGrid(5, 5, wall(2, [0, 1, 2, 3]));
    const start = { x: 0, y: 0 };
    const target = { x: 4, y: 0 };
    const r = route(findPath(grid, start, target), start);
    expect(r[r.length - 1]).toEqual(target);
    expect(r.some((c) => c.x === 2 && c.y === 4)).toBe(true);
  });

  it('only steps on free, in-bounds cells, one cell at a time', () => {
    const blocked = [...wall(2, [0, 1, 2, 3]), { x: 3, y: 3 }, { x: 4, y: 2 }];
    const grid = createGrid(5, 5, blocked);
    const start = { x: 0, y: 0 };
    const r = route(findPath(grid, start, { x: 4, y: 3 }), start);
    for (const c of r) {
      expect(isFree(grid, c), `(${c.x},${c.y}) free`).toBe(true);
      expect(blocked.some((b) => b.x === c.x && b.y === c.y)).toBe(false);
    }
    for (let i = 1; i < r.length; i++) {
      const dx = Math.abs(r[i].x - r[i - 1].x);
      const dy = Math.abs(r[i].y - r[i - 1].y);
      expect(Math.max(dx, dy)).toBe(1);
    }
  });

  it('does not cut diagonally between two blocked cells', () => {
    const grid = createGrid(2, 2, [
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ]);
    expect(unreachable(findPath(grid, { x: 0, y: 0 }, { x: 1, y: 1 }))).toBe(true);
  });

  it('reports an unreachable target', () => {
    const grid = createGrid(5, 3, wall(2, [0, 1, 2]));
    expect(unreachable(findPath(grid, { x: 0, y: 1 }, { x: 4, y: 1 }))).toBe(true);
  });

  it('handles start equal to target', () => {
    const grid = createGrid(4, 4, []);
    const start = { x: 2, y: 2 };
    const r = route(findPath(grid, start, start), start);
    expect(r).toEqual([start]);
  });
});

describe('nearestFreeCell', () => {
  const blocks = [1, 2, 3].flatMap((x) => wall(x, [1, 2, 3]));

  it('returns a free cell unchanged', () => {
    const grid = createGrid(5, 5, blocks);
    expect(nearestFreeCell(grid, { x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
  });

  it('moves a tap on a blocked cell to the nearest free cell', () => {
    const grid = createGrid(5, 5, blocks);
    expect(nearestFreeCell(grid, { x: 1, y: 2 })).toEqual({ x: 0, y: 2 });
    expect(nearestFreeCell(grid, { x: 3, y: 2 })).toEqual({ x: 4, y: 2 });
  });

  it('moves a tap outside the grid to the nearest free cell', () => {
    const grid = createGrid(5, 5, blocks);
    expect(nearestFreeCell(grid, { x: -3, y: 2 })).toEqual({ x: 0, y: 2 });
  });

  it('is deterministic on ties and always returns a free cell', () => {
    const grid = createGrid(5, 5, [{ x: 2, y: 2 }]);
    const a = nearestFreeCell(grid, { x: 2, y: 2 });
    const b = nearestFreeCell(grid, { x: 2, y: 2 });
    expect(a).toEqual(b);
    expect(a && isFree(grid, a)).toBe(true);
  });

  it('feeds the path finder', () => {
    const grid = createGrid(5, 5, blocks);
    const start = { x: 0, y: 0 };
    const goal = nearestFreeCell(grid, { x: 2, y: 2 }) as Cell;
    const r = route(findPath(grid, start, goal), start);
    expect(r[r.length - 1]).toEqual(goal);
  });
});
