import { describe, expect, it } from 'vitest';
import { findPath, isFree, nearestFreeCell, type Cell } from '../pathfinding';
import { buildGrid, CELL_SIZE } from '../walkController';
import type { Point } from '../types';
import { villageRoom } from './villageRoom';
import { winterRoom } from './winterRoom';

// Contract (villageRoom.ts): a Room in the usual room shape. Its gate object leads to the
// winter room through a `target` field holding the target room's id.

const toCell = (p: Point): Cell => ({
  x: Math.floor(p.x / CELL_SIZE),
  y: Math.floor(p.y / CELL_SIZE),
});

const gate = () => {
  const g = villageRoom.objects.find((o) => /gate/i.test(o.id));
  if (!g) throw new Error('village room has no gate object');
  return g;
};

describe('villageRoom walk grid', () => {
  const grid = buildGrid(villageRoom);

  it('has a grid that covers the whole room', () => {
    expect(grid.cols).toBe(Math.ceil(villageRoom.width / CELL_SIZE));
    expect(grid.rows).toBe(Math.ceil(villageRoom.height / CELL_SIZE));
    expect(grid.blocked.length).toBe(grid.cols * grid.rows);
  });

  it('has a spawn point and the spawn cell is walkable', () => {
    expect(villageRoom.spawn).toBeDefined();
    expect(isFree(grid, toCell(villageRoom.spawn!))).toBe(true);
  });

  it('keeps every blocked area inside the room bounds', () => {
    for (const b of villageRoom.blocked) {
      expect(b.width).toBeGreaterThan(0);
      expect(b.height).toBeGreaterThan(0);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(villageRoom.width);
      expect(b.y + b.height).toBeLessThanOrEqual(villageRoom.height);
    }
  });

  it('places every object inside the room on a walkable cell', () => {
    for (const o of villageRoom.objects) {
      expect(o.position.x, `${o.id} x`).toBeGreaterThanOrEqual(0);
      expect(o.position.y, `${o.id} y`).toBeGreaterThanOrEqual(0);
      expect(o.position.x, `${o.id} x`).toBeLessThanOrEqual(villageRoom.width);
      expect(o.position.y, `${o.id} y`).toBeLessThanOrEqual(villageRoom.height);
      expect(isFree(grid, toCell(o.position)), `${o.id} cell walkable`).toBe(true);
    }
  });

  it('has unique object ids', () => {
    const ids = villageRoom.objects.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('reaches the gate from the spawn over walkable cells', () => {
    const start = toCell(villageRoom.spawn!);
    const exit = nearestFreeCell(grid, toCell(gate().position));
    expect(exit).not.toBeNull();
    const path = findPath(grid, start, exit!);
    expect(path).not.toBeNull();
    expect(path![0]).toEqual(start);
    expect(path![path!.length - 1]).toEqual(exit);
    for (const c of path!) expect(isFree(grid, c), `blocked ${c.x},${c.y}`).toBe(true);
  });
});

describe('villageRoom winter gate', () => {
  it('has a gate object with a position inside the room', () => {
    const g = gate();
    expect(g.position.x).toBeGreaterThanOrEqual(0);
    expect(g.position.y).toBeGreaterThanOrEqual(0);
    expect(g.position.x).toBeLessThanOrEqual(villageRoom.width);
    expect(g.position.y).toBeLessThanOrEqual(villageRoom.height);
  });

  it('has a target that is the winter room', () => {
    const g = gate() as typeof villageRoom.objects[number] & { target?: string };
    expect(g.target).toBe(winterRoom.id);
  });

  it('has a short, non-empty inspect line', () => {
    const g = gate();
    expect(g.inspect.trim().length).toBeGreaterThan(0);
    expect(g.inspect.length).toBeLessThanOrEqual(100);
  });
});
