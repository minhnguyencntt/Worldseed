import { describe, expect, it } from 'vitest';
import { buildGrid, CELL_SIZE } from '../walkController';
import { findPath, isFree } from '../pathfinding';
import type { Point } from '../types';
import { boysRoom, doorWalkTarget } from './boysRoom';
import { winterRoom } from './winterRoom';

const filled = (s: unknown) => typeof s === 'string' && s.trim().length > 0;

const toCell = (p: Point) => ({
  x: Math.floor(p.x / CELL_SIZE),
  y: Math.floor(p.y / CELL_SIZE),
});

/** Points the winter room must keep blocked: the cottage, trees, snowman, fence and pond. */
const BLOCKED_POINTS: Record<string, Point> = {
  cottage: { x: 160, y: 50 },
  'bare tree (left)': { x: 40, y: 60 },
  'bare tree (right)': { x: 290, y: 60 },
  'christmas tree trunk': { x: 65, y: 88 },
  snowman: { x: 258, y: 122 },
  fence: { x: 100, y: 165 },
  pond: { x: 240, y: 138 },
};

const objectNamed = (id: string) => {
  const o = winterRoom.objects.find((obj) => obj.id === id);
  if (!o) throw new Error(`winter room has no ${id} object`);
  return o;
};

describe('winterRoom grid', () => {
  const grid = buildGrid(winterRoom);

  it('blocks the cottage, trees, snowman, fence and pond', () => {
    for (const [what, point] of Object.entries(BLOCKED_POINTS)) {
      expect(isFree(grid, toCell(point)), `${what} should be blocked`).toBe(false);
    }
  });

  it('blocks the inspectable tree and snowman where they stand', () => {
    expect(isFree(grid, toCell(objectNamed('tree').position))).toBe(false);
    expect(isFree(grid, toCell(objectNamed('snowman').position))).toBe(false);
  });

  it('has a spawn for the boy', () => {
    expect(winterRoom.spawn).toBeDefined();
  });

  it('keeps the spawn cell free', () => {
    expect(isFree(grid, toCell(winterRoom.spawn!))).toBe(true);
  });

  it('keeps the door approach cell free and inside the room', () => {
    const target = doorWalkTarget(winterRoom);
    expect(target.x).toBeGreaterThanOrEqual(0);
    expect(target.x).toBeLessThan(winterRoom.width);
    expect(target.y).toBeGreaterThanOrEqual(0);
    expect(target.y).toBeLessThan(winterRoom.height);
    expect(isFree(grid, toCell(target))).toBe(true);
  });

  it('lets the spawn reach the door approach cell', () => {
    const spawn = toCell(winterRoom.spawn!);
    const goal = toCell(doorWalkTarget(winterRoom));
    const path = findPath(grid, spawn, goal);
    expect(path).not.toBeNull();
    expect(path![path!.length - 1]).toEqual(goal);
  });
});

describe('winterRoom objects', () => {
  it('has an inspectable tree, a snowman and presents', () => {
    const ids = winterRoom.objects.map((o) => o.id);
    expect(ids).toContain('tree');
    expect(ids).toContain('snowman');
    expect(ids.some((id) => id.includes('present'))).toBe(true);
  });

  it.each([
    ['tree', () => objectNamed('tree')],
    ['snowman', () => objectNamed('snowman')],
  ])('%s has a short, non-empty inspect line', (_label, get) => {
    const o = get();
    expect(filled(o.inspect)).toBe(true);
    expect(o.inspect.length).toBeLessThanOrEqual(100);
  });

  it('every present has a short, non-empty inspect line', () => {
    const presents = winterRoom.objects.filter((o) => o.id.includes('present'));
    expect(presents.length).toBeGreaterThan(0);
    for (const p of presents) {
      expect(filled(p.inspect), `${p.id} inspect`).toBe(true);
      expect(p.inspect.length, `${p.id} inspect length`).toBeLessThanOrEqual(100);
    }
  });

  it('has unique object ids', () => {
    const ids = winterRoom.objects.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps every object inside the room bounds', () => {
    for (const o of winterRoom.objects) {
      expect(o.position.x, `${o.id} x`).toBeGreaterThanOrEqual(0);
      expect(o.position.y, `${o.id} y`).toBeGreaterThanOrEqual(0);
      expect(o.position.x, `${o.id} x`).toBeLessThanOrEqual(winterRoom.width);
      expect(o.position.y, `${o.id} y`).toBeLessThanOrEqual(winterRoom.height);
    }
  });

  it('keeps every blocked area inside the room bounds', () => {
    expect(winterRoom.blocked.length).toBeGreaterThan(0);
    for (const b of winterRoom.blocked) {
      expect(b.width).toBeGreaterThan(0);
      expect(b.height).toBeGreaterThan(0);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(winterRoom.width);
      expect(b.y + b.height).toBeLessThanOrEqual(winterRoom.height);
    }
  });

  it('is a different world from the boy\'s room', () => {
    expect(winterRoom.id).not.toBe(boysRoom.id);
  });
});
