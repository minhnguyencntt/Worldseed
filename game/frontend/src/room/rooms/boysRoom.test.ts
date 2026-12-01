import { describe, expect, it } from 'vitest';
import { boysRoom } from './boysRoom';

const filled = (s: unknown) => typeof s === 'string' && s.trim().length > 0;

describe('boysRoom data', () => {
  it('has a room id and positive bounds', () => {
    expect(filled(boysRoom.id)).toBe(true);
    expect(boysRoom.width).toBeGreaterThan(0);
    expect(boysRoom.height).toBeGreaterThan(0);
  });

  it('has objects', () => {
    expect(boysRoom.objects.length).toBeGreaterThan(0);
  });

  it('every object has id, name, inspect text, search text and a loot list', () => {
    for (const o of boysRoom.objects) {
      expect(filled(o.id), `object id`).toBe(true);
      expect(filled(o.name), `${o.id} name`).toBe(true);
      expect(filled(o.inspect), `${o.id} inspect`).toBe(true);
      expect(filled(o.search), `${o.id} search`).toBe(true);
      expect(Array.isArray(o.loot), `${o.id} loot`).toBe(true);
    }
  });

  it('every loot item has id, name, description and icon name', () => {
    for (const o of boysRoom.objects) {
      for (const item of o.loot) {
        expect(filled(item.id), `${o.id} loot id`).toBe(true);
        expect(filled(item.name), `${item.id} name`).toBe(true);
        expect(filled(item.description), `${item.id} description`).toBe(true);
        expect(filled(item.icon), `${item.id} icon`).toBe(true);
      }
    }
  });

  it('has unique object ids and unique loot ids', () => {
    const ids = boysRoom.objects.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    const lootIds = boysRoom.objects.flatMap((o) => o.loot.map((l) => l.id));
    expect(new Set(lootIds).size).toBe(lootIds.length);
  });

  it('keeps object positions inside the room', () => {
    for (const o of boysRoom.objects) {
      expect(o.position.x, `${o.id} x`).toBeGreaterThanOrEqual(0);
      expect(o.position.y, `${o.id} y`).toBeGreaterThanOrEqual(0);
      expect(o.position.x, `${o.id} x`).toBeLessThanOrEqual(boysRoom.width);
      expect(o.position.y, `${o.id} y`).toBeLessThanOrEqual(boysRoom.height);
    }
  });

  it('keeps blocked areas inside the room', () => {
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
});
