import { describe, expect, it } from 'vitest';
import { findPath, isFree, nearestFreeCell, type Cell } from '../pathfinding';
import { buildGrid, CELL_SIZE } from '../walkController';
import { gardenRoom } from './gardenRoom';

const cellOf = (p: { x: number; y: number }): Cell => ({
  x: Math.floor(p.x / CELL_SIZE),
  y: Math.floor(p.y / CELL_SIZE),
});
const door = () => gardenRoom.objects.find((o) => /door/i.test(o.id))!;
const gate = () => gardenRoom.objects.find((o) => /gate/i.test(o.id))!;
const inBounds = (p: { x: number; y: number }) =>
  p.x >= 0 && p.y >= 0 && p.x < gardenRoom.width && p.y < gardenRoom.height;

describe('gardenRoom data', () => {
  it('has a cottage door, a gate area, blocked areas and a spawn', () => {
    expect(door()).toBeDefined();
    expect(gate()).toBeDefined();
    expect(gardenRoom.blocked.length).toBeGreaterThan(0);
    expect(gardenRoom.spawn).toBeDefined();
  });

  it('keeps object, spawn and blocked-area coordinates inside the grid', () => {
    for (const o of gardenRoom.objects) expect(inBounds(o.position), o.id).toBe(true);
    expect(inBounds(gardenRoom.spawn!)).toBe(true);
    for (const b of gardenRoom.blocked) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(gardenRoom.width);
      expect(b.y + b.height).toBeLessThanOrEqual(gardenRoom.height);
    }
  });

  it('puts a walkable spawn tile right in front of the door', () => {
    const grid = buildGrid(gardenRoom);
    const s = cellOf(gardenRoom.spawn!);
    const d = cellOf(door().position);
    expect(isFree(grid, s)).toBe(true);
    expect(s.y).toBeGreaterThan(d.y);
    expect(Math.abs(s.x - d.x)).toBeLessThanOrEqual(1);
    expect(s.y - d.y).toBeLessThanOrEqual(2);
  });

  it('finds a path from the door to the gate that avoids blocked areas', () => {
    const grid = buildGrid(gardenRoom);
    const start = cellOf(gardenRoom.spawn!);
    const target = nearestFreeCell(grid, cellOf(gate().position));
    expect(target).not.toBeNull();
    const path = findPath(grid, start, target!);
    expect(path).not.toBeNull();
    expect(path![0]).toEqual(start);
    expect(path![path!.length - 1]).toEqual(target);
    for (const c of path!) expect(isFree(grid, c), `blocked ${c.x},${c.y}`).toBe(true);
  });

  // Positions below are read off garden-scene.webp (320x180): cottage walls end near y=100,
  // door sits at the wall base around x=160, oaks frame both sides, flower bed lower-left,
  // pond lower-right, picket fence along the bottom with the gate at x=160.
  const WALL_BASE = 100;
  const solid: Array<[string, number, number]> = [
    ['cottage wall', 120, 70],
    ['cottage roof', 150, 30],
    ['cottage window', 125, 80],
    ['left oak', 30, 50],
    ['right oak', 250, 40],
    ['far right oak', 290, 80],
    ['flower bed', 75, 125],
    ['pond / well', 230, 125],
    ['fence left', 50, 165],
    ['fence right', 250, 165],
  ];

  it('blocks the cottage, oaks, beds, pond and fence from the art', () => {
    const grid = buildGrid(gardenRoom);
    for (const [name, x, y] of solid) expect(isFree(grid, cellOf({ x, y })), name).toBe(false);
  });

  it('keeps the door, spawn and path cells free', () => {
    const grid = buildGrid(gardenRoom);
    expect(isFree(grid, cellOf(gardenRoom.spawn!))).toBe(true);
    for (const y of [110, 130, 150]) expect(isFree(grid, cellOf({ x: 160, y })), `path y=${y}`).toBe(true);
    const d = nearestFreeCell(grid, cellOf(door().position))!;
    expect(d).not.toBeNull();
    expect(Math.abs(d.x * CELL_SIZE - door().position.x)).toBeLessThanOrEqual(2 * CELL_SIZE);
    expect(Math.abs(d.y * CELL_SIZE - door().position.y)).toBeLessThanOrEqual(2 * CELL_SIZE);
  });

  it('places the door at the cottage wall base and the spawn just below it', () => {
    expect(door().position.y).toBeGreaterThanOrEqual(85);
    expect(door().position.y).toBeLessThanOrEqual(WALL_BASE + 5);
    expect(Math.abs(door().position.x - 160)).toBeLessThanOrEqual(15);
    expect(gardenRoom.spawn!.y).toBeGreaterThanOrEqual(WALL_BASE);
    expect(gardenRoom.spawn!.y - door().position.y).toBeLessThanOrEqual(30);
  });

  it('stops the boy on free cells when sent to door, path, beds and pond', () => {
    const grid = buildGrid(gardenRoom);
    const start = cellOf(gardenRoom.spawn!);
    const targets: Array<[string, { x: number; y: number }]> = [
      ['door', door().position],
      ['path', { x: 160, y: 140 }],
      ['beds', { x: 75, y: 125 }],
      ['well / pond', { x: 230, y: 125 }],
    ];
    for (const [name, t] of targets) {
      const end = nearestFreeCell(grid, cellOf(t));
      expect(end, name).not.toBeNull();
      expect(isFree(grid, end!), name).toBe(true);
      const path = findPath(grid, start, end!);
      expect(path, name).not.toBeNull();
      expect(path![path!.length - 1], name).toEqual(end);
      for (const c of path!) expect(isFree(grid, c), `${name} ${c.x},${c.y}`).toBe(true);
    }
  });

  it('keeps door and spawn reachable from each other and from the gate', () => {
    const grid = buildGrid(gardenRoom);
    const spawn = cellOf(gardenRoom.spawn!);
    const door1 = nearestFreeCell(grid, cellOf(door().position))!;
    const gateCell = nearestFreeCell(grid, cellOf(gate().position))!;
    expect(findPath(grid, spawn, door1)).not.toBeNull();
    expect(findPath(grid, door1, spawn)).not.toBeNull();
    expect(findPath(grid, gateCell, door1)).not.toBeNull();
  });

  it('snaps a tap on the roof to a free cell at or below the wall base', () => {
    const grid = buildGrid(gardenRoom);
    for (const p of [{ x: 160, y: 15 }, { x: 125, y: 40 }, { x: 200, y: 50 }, { x: 165, y: 70 }, { x: 140, y: 90 }]) {
      const c = nearestFreeCell(grid, cellOf(p));
      expect(c, `tap ${p.x},${p.y}`).not.toBeNull();
      expect(isFree(grid, c!)).toBe(true);
      expect(c!.y * CELL_SIZE, `tap ${p.x},${p.y}`).toBeGreaterThanOrEqual(WALL_BASE - CELL_SIZE);
    }
  });
});
