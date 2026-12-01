import { describe, expect, it } from 'vitest';
import { createDefaultState } from '../gameState';
import { boysRoom } from './boysRoom';

const filled = (s: unknown) => typeof s === 'string' && s.trim().length > 0;

const EXPECTED_LOOT: Record<string, string[]> = {
  bookshelf: ['letter', 'old book'],
  wardrobe: ['travel cloak'],
  bed: ['coins'],
  pillow: ['coins'],
  table: ['game shell', 'journal', 'quill'],
  map: [],
  door: [],
  window: [],
  backpack: [],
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
      const names = o.loot.map((l) => norm(l.name)).sort();
      expect(names, `${o.id} loot`).toEqual([...EXPECTED_LOOT[o.id]].sort());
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
