import { describe, it, expect } from 'vitest';
import { isInventoryFull } from '../src/systems/inventory';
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
