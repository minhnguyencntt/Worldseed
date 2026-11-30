import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import { loadWorld } from '../src/content/loader';
import { validateContainers } from '../src/content/containers';

const WORLD_DIR = resolve(__dirname, '../src/content/worlds/the-boys-room');

describe('bedroom containers content', () => {
  it('loads five containers with items', () => {
    // Given the bedroom world loaded from content
    const world = loadWorld(WORLD_DIR) as any;
    // Then five containers exist, each with 1 to 3 known items
    const ids = world.containers.map((c: any) => c.id).sort();
    expect(ids).toEqual(['backpack', 'bookshelf', 'desk-drawer', 'toy-chest', 'wardrobe']);
    const itemIds = new Set(world.items.map((i: any) => i.id));
    for (const c of world.containers) {
      expect(c.items.length).toBeGreaterThanOrEqual(1);
      expect(c.items.length).toBeLessThanOrEqual(3);
      for (const id of c.items) expect(itemIds.has(id)).toBe(true);
    }
    const shelf = world.containers.find((c: any) => c.id === 'bookshelf');
    expect(shelf.items).toContain('dragons-book');
    const book = world.items.find((i: any) => i.id === 'dragons-book');
    expect(book.pages).toHaveLength(2);
  });

  it('validateContainers throws for an unknown item id', () => {
    const world = loadWorld(WORLD_DIR) as any;
    const bad = {
      ...world,
      containers: [{ id: 'bookshelf', objectId: 'bookshelf', name: 'Bookshelf', items: ['no-such-item'] }],
    };
    expect(() => validateContainers(bad)).toThrow();
  });

  it('validateContainers throws for zero or four items', () => {
    const world = loadWorld(WORLD_DIR) as any;
    const ids = world.items.map((i: any) => i.id);
    const mk = (items: string[]) => ({
      ...world,
      containers: [{ id: 'bookshelf', objectId: 'bookshelf', name: 'Bookshelf', items }],
    });
    expect(() => validateContainers(mk([]))).toThrow();
    expect(() => validateContainers(mk([ids[0], ids[1], ids[2], ids[3]]))).toThrow();
  });

  it('validateContainers accepts the loaded bedroom world', () => {
    expect(() => validateContainers(loadWorld(WORLD_DIR) as any)).not.toThrow();
  });
});
