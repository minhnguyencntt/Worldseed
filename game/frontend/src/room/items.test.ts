import { describe, expect, it } from 'vitest';
import { createDefaultState, type GameState } from './gameState';
import { createItem, useItem } from './items';

// Contract (usable items):
//  - useItem(state, itemId, place) uses one item at a place. It returns { used, line }.
//  - The seed fits the place 'soil-patch'. There it plants the patch (patch becomes 'planted'),
//    adds a journal entry about the seed, and removes exactly one seed from the inventory.
//  - Used anywhere else, the state is left unchanged and `line` is the boy's line (non-empty).
//  - A new game holds no seed; the Backpack gives it. These cases start from a boy holding one.

const SOIL_PATCH = 'soil-patch';

const seedCount = (s: GameState) => s.inventory.filter((i) => i.id === 'seed').length;

/** A fresh game whose inventory is replaced by the given items. */
const withInventory = (inventory: GameState['inventory']): GameState => ({
  ...createDefaultState(),
  inventory,
});

const key = { id: 'key', name: 'Brass key', description: 'Opens something.', icon: 'key' };

describe('items: use where it fits', () => {
  it('using the seed on the soil patch plants the patch', () => {
    const state = withInventory([createItem('seed')]);
    const result = useItem(state, 'seed', SOIL_PATCH);
    expect(result.used).toBe(true);
    expect(state.patch).toBe('planted');
  });

  it('using the seed on the soil patch adds a journal entry about the seed', () => {
    const state = withInventory([createItem('seed')]);
    const before = state.journal.length;
    useItem(state, 'seed', SOIL_PATCH);
    expect(state.journal).toHaveLength(before + 1);
    expect(state.journal[state.journal.length - 1]).toMatch(/seed/i);
  });

  it('using the seed on the soil patch removes that one seed', () => {
    const state = withInventory([createItem('seed')]);
    expect(seedCount(state)).toBe(1);
    useItem(state, 'seed', SOIL_PATCH);
    expect(seedCount(state)).toBe(0);
  });

  it('removes exactly one copy when there are two seeds', () => {
    const state = withInventory([createItem('seed'), createItem('seed')]);
    expect(seedCount(state)).toBe(2);
    useItem(state, 'seed', SOIL_PATCH);
    expect(seedCount(state)).toBe(1);
  });

  it('leaves other inventory items in place', () => {
    const state = withInventory([createItem('seed'), key]);
    useItem(state, 'seed', SOIL_PATCH);
    expect(state.inventory).toEqual([key]);
  });
});

describe('items: use elsewhere', () => {
  it.each(['bed', 'door', 'window'])('using the seed at "%s" changes nothing', (place) => {
    const state = createDefaultState();
    const before = structuredClone(state);
    useItem(state, 'seed', place);
    expect(state).toEqual(before);
  });

  it.each(['bed', 'door', 'window'])('using the seed at "%s" is not used', (place) => {
    expect(useItem(createDefaultState(), 'seed', place).used).toBe(false);
  });

  it.each(['bed', 'door', 'window'])('using the seed at "%s" returns the boy\'s line', (place) => {
    const { line } = useItem(createDefaultState(), 'seed', place);
    expect(typeof line).toBe('string');
    expect(line.trim().length).toBeGreaterThan(0);
  });

  it('keeps the seed and the empty patch when used elsewhere', () => {
    const state = withInventory([createItem('seed')]);
    useItem(state, 'seed', 'door');
    expect(seedCount(state)).toBe(1);
    expect(state.patch).toBe('empty');
  });
});
