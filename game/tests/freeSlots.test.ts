import { describe, it, expect } from 'vitest';
import { freeSlots, addItem } from '../src/systems/inventory';
import { createInitialState } from '../src/state/gameState';
import { validWorld, validScene } from './fixtures/valid-world';

const withItems = (n: number) => ({
  ...createInitialState(validWorld, validScene),
  inventory: Array.from({ length: n }, (_, i) => `item-${i}`),
});

describe('freeSlots', () => {
  it('returns 8 for an empty inventory', () => {
    expect(freeSlots(withItems(0))).toBe(8);
  });

  it('returns 5 for a state holding 3 items', () => { expect(freeSlots(withItems(3))).toBe(5); });
  it('returns 0 for a state holding exactly 8 items', () => { expect(freeSlots(withItems(8))).toBe(0); });
  it('returns 0, not a negative number, for a state holding 10 items', () => { expect(freeSlots(withItems(10))).toBe(0); });

  it('takes its capacity from the addItem guard', () => {
    const full = withItems(8);
    expect(freeSlots(full)).toBe(0);
    expect(addItem(full, 'new-item')).toEqual(full);

    const almostFull = withItems(7);
    expect(freeSlots(almostFull)).toBe(1);
    expect(addItem(almostFull, 'new-item').inventory).toHaveLength(8);
  });
});
