import { describe, expect, it } from 'vitest';
import { findPath, isFree, nearestFreeCell, type Cell } from '../pathfinding';
import { SHOPS } from '../shops';
import { buildGrid, CELL_SIZE } from '../walkController';
import type { BlockedArea, Point } from '../types';
import { villageRoom, villageStalls } from './villageRoom';
import { winterRoom } from './winterRoom';

// Contract (villageRoom.ts): a Room in the usual room shape. Its gate object leads to the
// winter room through a `target` field holding the target room's id.
//
// Contract (stalls): `villageStalls` lists one stall per shop, each { shopId, tap, walk }:
//  - shopId names a shop in SHOPS (src/room/shops.ts); every shop has exactly one stall.
//  - tap is the stall's tap area in room coordinates, a BlockedArea. It is at least 44x44 so it
//    stays at least 44x44 CSS pixels at the smallest scale (the room is 320 wide), it lies inside
//    the room, and it does not overlap another stall's tap area.
//  - walk is the point the boy walks to when the stall is tapped. It lies inside the room, outside
//    every stall's tap area, on a walkable cell that the boy can reach from the spawn.

/** Smallest tap size in room units: 44 CSS pixels at the smallest scale (320 room pixels wide). */
const MIN_TAP = 44;

const inside = (r: BlockedArea, p: Point) =>
  p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height;

const overlaps = (a: BlockedArea, b: BlockedArea) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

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

describe('villageRoom stalls', () => {
  const grid = buildGrid(villageRoom);
  const start = () => toCell(villageRoom.spawn!);

  it('has one stall for every shop', () => {
    expect(villageStalls.length).toBeGreaterThanOrEqual(SHOPS.length);
    for (const s of SHOPS) {
      const mine = villageStalls.filter((st) => st.shopId === s.id);
      expect(mine, `stalls for shop ${s.id}`).toHaveLength(1);
    }
  });

  it('only has stalls for shops that exist', () => {
    const shopIds = new Set(SHOPS.map((s) => s.id));
    for (const st of villageStalls) {
      expect(shopIds.has(st.shopId), `stall for ${st.shopId}`).toBe(true);
    }
  });

  it('gives every stall a tap area inside the room', () => {
    for (const st of villageStalls) {
      expect(st.tap.x, `${st.shopId} tap x`).toBeGreaterThanOrEqual(0);
      expect(st.tap.y, `${st.shopId} tap y`).toBeGreaterThanOrEqual(0);
      expect(st.tap.x + st.tap.width, `${st.shopId} tap right`).toBeLessThanOrEqual(villageRoom.width);
      expect(st.tap.y + st.tap.height, `${st.shopId} tap bottom`).toBeLessThanOrEqual(villageRoom.height);
    }
  });

  it('makes every stall tap area at least 44x44', () => {
    for (const st of villageStalls) {
      expect(st.tap.width, `${st.shopId} tap width`).toBeGreaterThanOrEqual(MIN_TAP);
      expect(st.tap.height, `${st.shopId} tap height`).toBeGreaterThanOrEqual(MIN_TAP);
    }
  });

  it('gives each stall its own tap area, with no two overlapping', () => {
    for (let i = 0; i < villageStalls.length; i++) {
      for (let j = i + 1; j < villageStalls.length; j++) {
        const a = villageStalls[i];
        const b = villageStalls[j];
        expect(overlaps(a.tap, b.tap), `${a.shopId} tap overlaps ${b.shopId} tap`).toBe(false);
      }
    }
  });

  it('gives every stall a walk target inside the room', () => {
    for (const st of villageStalls) {
      expect(st.walk.x, `${st.shopId} walk x`).toBeGreaterThanOrEqual(0);
      expect(st.walk.y, `${st.shopId} walk y`).toBeGreaterThanOrEqual(0);
      expect(st.walk.x, `${st.shopId} walk x`).toBeLessThanOrEqual(villageRoom.width);
      expect(st.walk.y, `${st.shopId} walk y`).toBeLessThanOrEqual(villageRoom.height);
    }
  });

  it('puts every walk target outside every stall tap area', () => {
    for (const st of villageStalls) {
      for (const other of villageStalls) {
        expect(inside(other.tap, st.walk), `${st.shopId} walk inside ${other.shopId} tap`).toBe(false);
      }
    }
  });

  it('puts every walk target on a walkable cell', () => {
    for (const st of villageStalls) {
      expect(isFree(grid, toCell(st.walk)), `${st.shopId} walk cell walkable`).toBe(true);
    }
  });

  it('lets the boy walk from the spawn to every walk target', () => {
    for (const st of villageStalls) {
      const path = findPath(grid, start(), toCell(st.walk));
      expect(path, `${st.shopId} walk target reachable`).not.toBeNull();
      expect(path![path!.length - 1]).toEqual(toCell(st.walk));
    }
  });
});
