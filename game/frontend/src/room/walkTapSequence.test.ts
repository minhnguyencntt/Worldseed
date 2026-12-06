import { describe, expect, it } from 'vitest';
import { boysRoom, doorWalkTarget } from './rooms/boysRoom';
import { DEFAULT_SPAWN } from './gameState';
import { buildGrid, CELL_SIZE, createWalkController, type WalkController } from './walkController';
import { isFree, type Cell, type Grid } from './pathfinding';
import type { Point, RoomObject } from './types';

// No mocks: the real room data, grid, pathfinding and walk controller.
//
// A tap on an object walks the boy to a free cell within reach of it (the beside cell), and
// arrival reports that object once the walk is idle on that cell. The beside cell is the free
// cell centre nearest the object, within reach, closest to where the boy stands.

/** How close the boy must stand to an object (room px) to be beside it. */
const REACH = CELL_SIZE * 3;

const grid: Grid = buildGrid(boysRoom);

const center = (c: Cell): Point => ({ x: c.x * CELL_SIZE + CELL_SIZE / 2, y: c.y * CELL_SIZE + CELL_SIZE / 2 });
const cellOf = (p: Point): Cell => ({ x: Math.floor(p.x / CELL_SIZE), y: Math.floor(p.y / CELL_SIZE) });
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function objectById(id: string): RoomObject {
  const o = boysRoom.objects.find((x) => x.id === id);
  if (!o) throw new Error(`no object ${id}`);
  return o;
}

/** The beside cell for an object the boy approaches from `from`; undefined when no free cell is in reach. */
function besideCell(objectId: string, from: Cell): Point | undefined {
  if (objectId === 'door') return doorWalkTarget(boysRoom);
  const o = objectById(objectId);
  let best: { p: Point; score: number } | undefined;
  for (let y = 0; y < grid.rows; y++) {
    for (let x = 0; x < grid.cols; x++) {
      if (!isFree(grid, { x, y })) continue;
      const p = center({ x, y });
      const near = dist(p, o.position);
      if (near > REACH) continue;
      const score = near * 2 + Math.hypot(x - from.x, y - from.y) * 0.1;
      if (!best || score < best.score) best = { p, score };
    }
  }
  return best?.p;
}

/** Walk the controller to the end of its path, with a guard against a walk that never ends. */
function walkToEnd(walker: WalkController): void {
  let guard = 2000;
  while (walker.state === 'walking' && guard-- > 0) walker.advance();
  expect(guard, 'walk ended').toBeGreaterThan(0);
}

describe('tap sequence from one object to another in the real room', () => {
  it('a tap on the bed from the table arrival cell walks to a free cell within reach of the bed', () => {
    const tableSpot = besideCell('table', cellOf(DEFAULT_SPAWN)) as Point;
    expect(isFree(grid, cellOf(tableSpot))).toBe(true);

    const walker = createWalkController({ room: boysRoom, start: tableSpot });
    const bed = objectById('bed');
    const spot = besideCell('bed', cellOf(tableSpot)) as Point;
    expect(spot).toBeDefined();

    expect(walker.tapTo(spot)).toBe(true);
    expect(walker.state).toBe('walking');
    const path = walker.path;
    // The path ends on the bed's beside cell, and every cell on the way is free.
    expect(path[path.length - 1]).toEqual(cellOf(spot));
    for (const c of path) expect(isFree(grid, c), `(${c.x},${c.y}) free`).toBe(true);

    walkToEnd(walker);
    expect(walker.state).toBe('idle');
    expect(isFree(grid, walker.cell)).toBe(true);
    expect(dist(walker.position, bed.position)).toBeLessThanOrEqual(REACH);
    expect(walker.cell).toEqual(cellOf(spot));
  });

  it('every object can be reached from every other object arrival cell in the room', () => {
    const ids = boysRoom.objects.map((o) => o.id);
    const failures: string[] = [];

    for (const from of ids) {
      const fromObject = objectById(from);
      // Any free cell within reach of the object can be where the boy arrived for it.
      const arrivals: Cell[] = [];
      for (let y = 0; y < grid.rows; y++) {
        for (let x = 0; x < grid.cols; x++) {
          if (isFree(grid, { x, y }) && dist(center({ x, y }), fromObject.position) <= REACH) arrivals.push({ x, y });
        }
      }
      if (arrivals.length === 0) failures.push(`${from}: no arrival cell`);

      for (const arrival of arrivals) {
        for (const to of ids) {
          if (to === from) continue;
          const walker = createWalkController({ room: boysRoom, start: center(arrival) });
          const o = objectById(to);
          const spot = besideCell(to, walker.cell);
          const label = `${from}@(${arrival.x},${arrival.y})->${to}`;
          if (!spot) {
            failures.push(`${label}: no beside cell`);
            continue;
          }
          if (dist(walker.position, o.position) > REACH) {
            if (!walker.tapTo(spot)) {
              failures.push(`${label}: no walk to (${cellOf(spot).x},${cellOf(spot).y})`);
              continue;
            }
            walkToEnd(walker);
          }
          const end = walker.cell;
          if (!isFree(grid, end)) failures.push(`${label}: ended on a blocked cell (${end.x},${end.y})`);
          if (dist(walker.position, o.position) > REACH) {
            failures.push(`${label}: ended out of reach at (${end.x},${end.y})`);
          }
          if (walker.state !== 'idle') failures.push(`${label}: still walking`);
        }
      }
    }

    expect(failures).toEqual([]);
  });
});
