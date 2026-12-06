import { describe, expect, it } from 'vitest';
import { createDefaultState } from '../gameState';
import { buildGrid, CELL_SIZE } from '../walkController';
import { findPath, isFree } from '../pathfinding';
import { boysRoom, doorWalkTarget } from './boysRoom';

const filled = (s: unknown) => typeof s === 'string' && s.trim().length > 0;

const EXPECTED_LOOT: Record<string, string[]> = {
  bookshelf: ['letter', 'old book'],
  wardrobe: ['travel cloak', 'SWORD'],
  bed: ['coins'],
  pillow: ['coins'],
  table: ['game shell', 'journal', 'quill', 'old key'],
  map: [],
  door: [],
  window: [],
  pot: [],
  backpack: ['seed'],
};

const norm = (s: string) => s.toLowerCase().replace(/[-_]/g, ' ').trim();

describe('boysRoom data', () => {
  it('has the described objects and no others', () => {
    const ids = boysRoom.objects.map((o) => o.id).sort();
    expect(ids).toEqual(Object.keys(EXPECTED_LOOT).sort());
  });

  it('every object has non-empty name, inspect text and search text', () => {
    for (const o of boysRoom.objects) {
      expect(filled(o.name), `${o.id} name`).toBe(true);
      expect(filled(o.inspect), `${o.id} inspect`).toBe(true);
      expect(filled(o.search), `${o.id} search`).toBe(true);
      expect(Array.isArray(o.loot), `${o.id} loot`).toBe(true);
    }
  });

  it('loot per object matches the goal exactly', () => {
    for (const o of boysRoom.objects) {
      const expected = EXPECTED_LOOT[o.id];
      const names = o.loot
        .map((l) => norm(l.name))
        .map((n) => (expected.includes('SWORD') && n.includes('sword') ? 'SWORD' : n))
        .sort();
      expect(names, `${o.id} loot`).toEqual([...expected].sort());
    }
  });

  it('every loot item has id, description and icon', () => {
    for (const o of boysRoom.objects) {
      for (const item of o.loot) {
        expect(filled(item.id), `${o.id} loot id`).toBe(true);
        expect(filled(item.description), `${item.id} description`).toBe(true);
        expect(filled(item.icon), `${item.id} icon`).toBe(true);
      }
    }
  });

  it('has unique object ids', () => {
    const ids = boysRoom.objects.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps every object position inside the room bounds', () => {
    for (const o of boysRoom.objects) {
      expect(o.position.x, `${o.id} x`).toBeGreaterThanOrEqual(0);
      expect(o.position.y, `${o.id} y`).toBeGreaterThanOrEqual(0);
      expect(o.position.x, `${o.id} x`).toBeLessThanOrEqual(boysRoom.width);
      expect(o.position.y, `${o.id} y`).toBeLessThanOrEqual(boysRoom.height);
    }
  });

  it('keeps every blocked area inside the room bounds', () => {
    expect(boysRoom.blocked.length).toBeGreaterThan(0);
    for (const b of boysRoom.blocked) {
      expect(b.width).toBeGreaterThan(0);
      expect(b.height).toBeGreaterThan(0);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(boysRoom.width);
      expect(b.y + b.height).toBeLessThanOrEqual(boysRoom.height);
    }
  });

  it('keeps the spawn cell free of blocked areas and objects', () => {
    const spawn = createDefaultState().position;
    for (const b of boysRoom.blocked) {
      const inside =
        spawn.x >= b.x && spawn.x < b.x + b.width && spawn.y >= b.y && spawn.y < b.y + b.height;
      expect(inside, `spawn inside blocked area ${JSON.stringify(b)}`).toBe(false);
    }
    for (const o of boysRoom.objects) {
      expect(
        o.position.x === spawn.x && o.position.y === spawn.y,
        `spawn on object ${o.id}`,
      ).toBe(false);
    }
  });
});

describe('boysRoom door walk target', () => {
  const door = boysRoom.objects.find((o) => o.id === 'door')!;
  const toCell = (p: { x: number; y: number }) => ({
    x: Math.floor(p.x / CELL_SIZE),
    y: Math.floor(p.y / CELL_SIZE),
  });
  // Bottom edge of the blocked area that covers the door prop (or the door point itself).
  const doorAreaBottom = () => {
    const areas = boysRoom.blocked.filter(
      (b) =>
        door.position.x >= b.x &&
        door.position.x < b.x + b.width &&
        b.y <= door.position.y + 10 &&
        b.y + b.height >= door.position.y - 40,
    );
    return areas.length ? Math.max(...areas.map((b) => b.y + b.height)) : door.position.y;
  };

  it('is a free cell inside the room', () => {
    const target = doorWalkTarget(boysRoom);
    const grid = buildGrid(boysRoom);
    expect(isFree(grid, toCell(target))).toBe(true);
    expect(target.x).toBeGreaterThanOrEqual(0);
    expect(target.x).toBeLessThan(boysRoom.width);
    expect(target.y).toBeLessThan(boysRoom.height);
  });

  it('lies below the door blocked area, so the feet do not overlap the door', () => {
    const target = doorWalkTarget(boysRoom);
    expect(toCell(target).y * CELL_SIZE).toBeGreaterThanOrEqual(doorAreaBottom());
  });

  it('stays in front of the door horizontally', () => {
    const target = doorWalkTarget(boysRoom);
    expect(Math.abs(target.x - door.position.x)).toBeLessThanOrEqual(CELL_SIZE);
  });

  it('is reachable from the spawn with a path ending on the target cell', () => {
    const grid = buildGrid(boysRoom);
    const spawn = toCell(createDefaultState().position);
    const goal = toCell(doorWalkTarget(boysRoom));
    const path = findPath(grid, spawn, goal);
    expect(path).not.toBeNull();
    expect(path!.length).toBeGreaterThan(0);
    expect(path![path!.length - 1]).toEqual(goal);
  });
});
