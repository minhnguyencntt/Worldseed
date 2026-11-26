import { describe, it, expect } from 'vitest';
import { itemCount } from '../src/systems/inventory';
import { createInitialState } from '../src/state/gameState';
import { validWorld, validScene } from './fixtures/valid-world';

// GameState.inventory is string[] (see game/src/state/types.ts).
const ITEM_A = 'key';
const ITEM_B = 'coin';
const ITEM_C = 'letter';

describe('itemCount', () => {
  it('returns 0 for an empty inventory', () => {
    const base = createInitialState(validWorld, validScene);
    base.inventory = [];
    expect(itemCount(base)).toBe(0);
  });

  it('returns 3 for a filled inventory and leaves state unchanged', () => {
    const base = createInitialState(validWorld, validScene);
    base.inventory = [ITEM_A, ITEM_B, ITEM_C];
    const before = structuredClone(base);
    const ref = base.inventory;
    expect(itemCount(base)).toBe(3);
    expect(base).toEqual(before);
    expect(base.inventory).toBe(ref);
  });
});
