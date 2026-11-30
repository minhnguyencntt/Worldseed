import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import { loadWorld } from '../src/content/loader';
import { validateContainers } from '../src/content/containers';
import { createInitialState } from '../src/state/gameState';
import { takeItem } from '../src/state/runState';
import { loadRun } from '../src/state/save';
import { INVENTORY_CAPACITY } from '../src/systems/inventory';
import { CURRENT_VERSION } from '../src/state/persistence';

const WORLD_DIR = resolve(__dirname, '../src/content/worlds/the-boys-room');

// Item lists and Dragons Book pages as they are at HEAD (before the two new books).
const DRAGONS_PAGES = [
  'The first page shows a sleeping dragon curled around a mountain peak.',
  "The last page maps a hidden door behind a bookshelf in a boy's room.",
];
const OTHER_CONTAINERS: Record<string, string[]> = {
  'desk-drawer': ['note'],
  'toy-chest': ['coin'],
  wardrobe: ['flashlight', 'photo'],
  backpack: ['book'],
};
// Icons already used by existing book items at HEAD.
const BOOK_ICONS = ['item/dragons-book', 'item/book'];

function newBookIds(world: any): string[] {
  const shelf = world.containers.find((c: any) => c.id === 'bookshelf');
  return shelf.items.filter((id: string) => id !== 'dragons-book');
}

function freshRun(world: any): any {
  const scene = world.scenes.find((s: any) => s.id === world.startScene)!;
  return { ...createInitialState(world, scene), takenItems: [], openedContainers: [] };
}

describe('bedroom bookshelf books', () => {
  it('bookshelf holds dragons-book plus two new books with two pages each', () => {
    // Given the bedroom world loaded from content
    const world = loadWorld(WORLD_DIR) as any;
    // Then container validation passes
    expect(() => validateContainers(world)).not.toThrow();
    // And the bookshelf lists three ids: dragons-book plus two new ones
    const shelf = world.containers.find((c: any) => c.id === 'bookshelf');
    expect(shelf.items).toHaveLength(3);
    expect(shelf.items).toContain('dragons-book');
    const extra = newBookIds(world);
    expect(extra).toHaveLength(2);
    expect(new Set(shelf.items).size).toBe(3);
    // And each of the three books is a complete item with two non-empty pages and a book icon
    for (const id of shelf.items) {
      const item = world.items.find((i: any) => i.id === id);
      expect(item, `item ${id}`).toBeTruthy();
      expect(item.name.length).toBeGreaterThan(0);
      expect(item.description.length).toBeGreaterThan(0);
      expect(item.pages).toHaveLength(2);
      for (const p of item.pages) expect(p.trim().length).toBeGreaterThan(0);
      expect(BOOK_ICONS).toContain(item.icon);
    }
  });

  it('keeps the Dragons Book pages and the other containers unchanged', () => {
    const world = loadWorld(WORLD_DIR) as any;
    const book = world.items.find((i: any) => i.id === 'dragons-book');
    expect(book.pages).toEqual(DRAGONS_PAGES);
    for (const [id, items] of Object.entries(OTHER_CONTAINERS)) {
      expect(world.containers.find((c: any) => c.id === id).items).toEqual(items);
    }
  });

  it('takeItem moves a new book and respects a full inventory', () => {
    const world = loadWorld(WORLD_DIR) as any;
    const shelf = world.containers.find((c: any) => c.id === 'bookshelf');
    const visible = (run: any) => shelf.items.filter((id: string) => !run.takenItems.includes(id));
    const extra = newBookIds(world);
    expect(extra).toHaveLength(2);

    // Given a fresh run, when each new book is taken
    let run = freshRun(world);
    for (const id of extra) {
      run = takeItem(run, 'bookshelf', id);
      // Then it is in inventory and takenItems and gone from the visible list
      expect(run.inventory).toContain(id);
      expect(run.takenItems).toContain(id);
      expect(visible(run)).not.toContain(id);
    }

    // Given a run whose inventory is full, when a new book is taken
    const full = freshRun(world);
    full.inventory = Array.from({ length: INVENTORY_CAPACITY }, (_, i) => `filler-${i}`);
    const after = takeItem(full, 'bookshelf', extra[0]);
    // Then it is not added and still shows in the bookshelf
    expect(after.inventory).not.toContain(extra[0]);
    expect(visible(after)).toContain(extra[0]);
  });

  it('loadRun defaults takenItems and openedContainers for an older save', () => {
    // Given a save without takenItems and openedContainers
    const world = loadWorld(WORLD_DIR) as any;
    const scene = world.scenes.find((s: any) => s.id === world.startScene)!;
    const old = createInitialState(world, scene);
    const json = JSON.stringify({ version: CURRENT_VERSION, state: old });
    // When loaded
    const run = loadRun(json);
    // Then both lists are empty and the version is unchanged
    expect(run.takenItems).toEqual([]);
    expect(run.openedContainers).toEqual([]);
    expect(CURRENT_VERSION).toBe(1);
  });
});
