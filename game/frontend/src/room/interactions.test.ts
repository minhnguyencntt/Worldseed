import { describe, expect, it } from 'vitest';
import { createDefaultState } from './gameState';
import { inspect, isEmpty, loot, search } from './interactions';
import type { Room } from './types';

// Contract: inspect/search/loot(room, state, objectId) mutate `state` in place
// (inventory, looted, journal) and return a result object.
//  - inspect/search return { text } with the object's text.
//  - loot returns { items, empty }: items just taken (LootItem[]), empty true when
//    the object has nothing (left) to give. Looting before searching takes nothing.
//  - isEmpty(room, state, objectId) reports whether the object has nothing left.

const letter = {
  id: 'letter',
  name: 'Letter',
  description: 'A sealed letter.',
  icon: 'letter',
};

const room: Room = {
  id: 'test-room',
  name: 'Test Room',
  width: 320,
  height: 180,
  blocked: [],
  objects: [
    {
      id: 'bookshelf',
      name: 'Bookshelf',
      position: { x: 10, y: 10 },
      inspect: 'Dusty books line the shelves.',
      search: 'A letter is tucked between two books.',
      loot: [letter],
    },
    {
      id: 'rug',
      name: 'Rug',
      position: { x: 50, y: 50 },
      inspect: 'A worn rug.',
      search: 'Nothing under it.',
      loot: [],
    },
  ],
};

describe('inspect', () => {
  it('returns the inspect text and adds one journal entry without touching inventory', () => {
    const state = createDefaultState();
    const result = inspect(room, state, 'bookshelf');
    expect(result.text).toBe('Dusty books line the shelves.');
    expect(state.journal).toHaveLength(1);
    expect(state.journal[0]).toMatch(/inspect/i);
    expect(state.inventory).toEqual([]);
    expect(state.looted.size).toBe(0);
  });
});

describe('search then loot (acceptance)', () => {
  it('puts the letter in the inventory once with ordered journal entries; second loot is empty', () => {
    const state = createDefaultState();

    const found = search(room, state, 'bookshelf');
    expect(found.text).toBe('A letter is tucked between two books.');

    const first = loot(room, state, 'bookshelf');
    expect(first.items.map((i) => i.id)).toEqual(['letter']);
    expect(state.inventory.map((i) => i.id)).toEqual(['letter']);
    expect(isEmpty(room, state, 'bookshelf')).toBe(true);

    expect(state.journal).toHaveLength(2);
    expect(state.journal[0]).toMatch(/search/i);
    expect(state.journal[1]).toMatch(/loot/i);

    const second = loot(room, state, 'bookshelf');
    expect(second.items).toEqual([]);
    expect(second.empty).toBe(true);
    expect(state.inventory.map((i) => i.id)).toEqual(['letter']);
    expect(isEmpty(room, state, 'bookshelf')).toBe(true);
  });
});

describe('loot before search', () => {
  it('takes nothing and leaves the object lootable afterwards', () => {
    const state = createDefaultState();
    const result = loot(room, state, 'bookshelf');
    expect(result.items).toEqual([]);
    expect(state.inventory).toEqual([]);
    expect(state.looted.has('bookshelf')).toBe(false);
    expect(isEmpty(room, state, 'bookshelf')).toBe(false);

    search(room, state, 'bookshelf');
    loot(room, state, 'bookshelf');
    expect(state.inventory.map((i) => i.id)).toEqual(['letter']);
  });
});

describe('object with nothing to loot', () => {
  it('reports empty and adds nothing to the inventory', () => {
    const state = createDefaultState();
    search(room, state, 'rug');
    expect(isEmpty(room, state, 'rug')).toBe(true);
    const result = loot(room, state, 'rug');
    expect(result.items).toEqual([]);
    expect(result.empty).toBe(true);
    expect(state.inventory).toEqual([]);
  });
});
