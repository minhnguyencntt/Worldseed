import { describe, it, expect } from 'vitest';
import { addItem, isInventoryFull } from '../src/systems/inventory';
import { createInitialState } from '../src/state/gameState';
import { validWorld, validScene } from './fixtures/valid-world';

function makeState(n: number) {
  return {
    ...createInitialState(validWorld, validScene),
    inventory: Array.from({ length: n }, (_, i) => `item-${i}`),
  };
}

describe('isInventoryFull', () => {
  it('returns true when the inventory holds exactly 8 items', () => {
    expect(isInventoryFull(makeState(8))).toBe(true);
  });

  it('returns false when the inventory holds 7 items', () => {
    expect(isInventoryFull(makeState(7))).toBe(false);
  });
});

describe('addItem', () => {
  it('adds a new item to an empty inventory', () => {
    const result = addItem(makeState(0), 'new-item');
    expect(result.inventory).toHaveLength(1);
    expect(result.inventory).toContain('new-item');
  });

  it('returns the state unchanged when the inventory holds 8 items', () => {
    const s = makeState(8);
    const result = addItem(s, 'new-item');
    expect(result).toEqual(s);
    expect(result.inventory).toHaveLength(8);
    expect(result.inventory).not.toContain('new-item');
  });

  it('returns the state unchanged when the item id is already held', () => {
    const s = makeState(3);
    const result = addItem(s, 'item-1');
    expect(result).toEqual(s);
    expect(result.inventory).toHaveLength(3);
  });
});
