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

  it('keeps the spawn below the cottage wall base, never on roof or walls', () => {
    const cottage = gardenRoom.blocked.find((b) => b.x <= door().position.x && door().position.x < b.x + b.width && b.y < door().position.y)!;
    expect(cottage).toBeDefined();
    const wallBase = cottage.y + cottage.height;
    expect(gardenRoom.spawn!.y).toBeGreaterThanOrEqual(wallBase);
  });

  it('blocks every roof and wall cell of the cottage', () => {
    const grid = buildGrid(gardenRoom);
    for (let y = 10; y < 50; y += CELL_SIZE) {
      for (let x = 100; x < 220; x += CELL_SIZE) {
        expect(isFree(grid, cellOf({ x, y })), `cell ${x},${y}`).toBe(false);
      }
    }
  });

  it('snaps a tap on the roof to a free cell below the wall base', () => {
    const grid = buildGrid(gardenRoom);
    for (const p of [{ x: 160, y: 15 }, { x: 110, y: 30 }, { x: 210, y: 45 }, { x: 165, y: 40 }]) {
      const c = nearestFreeCell(grid, cellOf(p));
      expect(c).not.toBeNull();
      expect(isFree(grid, c!)).toBe(true);
      expect(c!.y * CELL_SIZE, `tap ${p.x},${p.y}`).toBeGreaterThanOrEqual(50);
    }
  });

  it('can reach the door from the gate (door is reachable)', () => {
    const grid = buildGrid(gardenRoom);
    const from = nearestFreeCell(grid, cellOf(gate().position))!;
    const front = cellOf(gardenRoom.spawn!);
    expect(findPath(grid, from, front)).not.toBeNull();
  });
});
