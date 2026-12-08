import { describe, expect, it } from 'vitest';
import { buildGrid, CELL_SIZE } from '../walkController';
import { findPath, isFree, nearestFreeCell } from '../pathfinding';
import type { Point } from '../types';
import { FALLEN_LANTERN_LINE } from '../interactions';
import { forestRoom } from './forestRoom';

// Contract: the Green Forest is one small walkable screen the size of its art (320x180), with
//  - 'seed-bag': the seed bag on the ground, taken into the backpack by a tap;
//  - 'fallen-lantern': the fallen lantern by the trail, whose inspect line is the boy's lantern line;
//  - 'trail': the trail back to the Home Garden, at the trail's end on the screen.

const toCell = (p: Point) => ({
  x: Math.floor(p.x / CELL_SIZE),
  y: Math.floor(p.y / CELL_SIZE),
});

const objectNamed = (id: string) => {
  const o = forestRoom.objects.find((obj) => obj.id === id);
  if (!o) throw new Error(`forest room has no ${id} object`);
  return o;
};

describe('forestRoom layout', () => {
  it('is the size of the forest art', () => {
    expect(forestRoom.width).toBe(320);
    expect(forestRoom.height).toBe(180);
  });

  it('has the seed bag, the fallen lantern and the trail back as objects inside the room', () => {
    for (const id of ['seed-bag', 'fallen-lantern', 'trail']) {
      const o = objectNamed(id);
      expect(o.position.x, `${id} x`).toBeGreaterThanOrEqual(0);
      expect(o.position.x, `${id} x`).toBeLessThan(forestRoom.width);
      expect(o.position.y, `${id} y`).toBeGreaterThanOrEqual(0);
      expect(o.position.y, `${id} y`).toBeLessThan(forestRoom.height);
    }
  });

  it('gives the fallen lantern the boy\'s lantern line', () => {
    expect(objectNamed('fallen-lantern').inspect).toBe(FALLEN_LANTERN_LINE);
  });

  it('has no loot on the room objects: the seed bag is taken by its own rule', () => {
    for (const o of forestRoom.objects) {
      expect(o.loot, `${o.id} has no loot`).toEqual([]);
    }
  });

  it('has a spawn for the boy on a free cell', () => {
    expect(forestRoom.spawn).toBeDefined();
    const grid = buildGrid(forestRoom);
    expect(isFree(grid, toCell(forestRoom.spawn!))).toBe(true);
  });
});

describe('forestRoom walking', () => {
  const grid = buildGrid(forestRoom);
  /** The free cell the boy walks to for an object: the object's own cell, or the nearest free one. */
  const standingCell = (id: string) => nearestFreeCell(grid, toCell(objectNamed(id).position));

  it.each(['seed-bag', 'fallen-lantern', 'trail'])('the boy can walk from the spawn to %s', (id) => {
    const goal = standingCell(id);
    expect(goal, `a free cell by ${id}`).not.toBeNull();
    expect(findPath(grid, toCell(forestRoom.spawn!), goal!), `a path to ${id}`).not.toBeNull();
  });

  it('the seed bag and the fallen lantern can be reached from the trail', () => {
    const trail = standingCell('trail')!;
    for (const id of ['seed-bag', 'fallen-lantern']) {
      expect(findPath(grid, trail, standingCell(id)!), `${id} from the trail`).not.toBeNull();
    }
  });
});
