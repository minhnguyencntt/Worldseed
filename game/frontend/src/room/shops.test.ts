import { describe, expect, it } from 'vitest';
import { createDefaultState, type GameState } from './gameState';
import { buy, SHOP_GOODS } from './shops';

// Contract (shops.ts):
//  - SHOP_GOODS: priced goods, each { id, name, description, icon, price } with a whole,
//    positive price and unique ids.
//  - buy(state, goodId) returns { bought }.
//      * Unknown goods, or a purse smaller than the price, are refused: bought false and the
//        state (purse, inventory, everything else) is unchanged.
//      * Otherwise the price is taken from the purse and the good is added to the inventory.

const good = SHOP_GOODS[0];

const withPurse = (purse: number): GameState => ({ ...createDefaultState(), purse });

describe('shop goods', () => {
  it('has at least one good', () => {
    expect(SHOP_GOODS.length).toBeGreaterThan(0);
  });

  it('gives every good a whole, positive price', () => {
    for (const g of SHOP_GOODS) {
      expect(Number.isInteger(g.price), `${g.id} price`).toBe(true);
      expect(g.price, `${g.id} price`).toBeGreaterThan(0);
    }
  });

  it('has unique good ids', () => {
    const ids = SHOP_GOODS.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('buying with too small a purse (refused)', () => {
  it('refuses, reports not bought, and changes nothing', () => {
    const state = withPurse(good.price - 1);
    state.journal.push('Earlier line');
    const before = structuredClone(state);

    const result = buy(state, good.id);

    expect(result.bought).toBe(false);
    expect(state).toEqual(before);
  });

  it('leaves the purse and inventory unchanged', () => {
    const state = withPurse(good.price - 1);
    buy(state, good.id);

    expect(state.purse).toBe(good.price - 1);
    expect(state.inventory).toEqual([]);
  });

  it('refuses an empty purse', () => {
    const state = withPurse(0);
    const result = buy(state, good.id);

    expect(result.bought).toBe(false);
    expect(state.purse).toBe(0);
    expect(state.inventory).toEqual([]);
  });

  it('refuses a good that is not in the shop and changes nothing', () => {
    const state = withPurse(1000);
    const before = structuredClone(state);

    const result = buy(state, 'no-such-good');

    expect(result.bought).toBe(false);
    expect(state).toEqual(before);
  });
});

describe('buying with enough coins', () => {
  it('spends the price and puts the item in the inventory', () => {
    const state = withPurse(good.price + 3);
    const result = buy(state, good.id);

    expect(result.bought).toBe(true);
    expect(state.purse).toBe(3);
    expect(state.inventory.map((i) => i.id)).toEqual([good.id]);
  });

  it('accepts a purse exactly equal to the price, leaving 0', () => {
    const state = withPurse(good.price);
    const result = buy(state, good.id);

    expect(result.bought).toBe(true);
    expect(state.purse).toBe(0);
    expect(state.inventory.map((i) => i.id)).toEqual([good.id]);
  });

  it('never adds a coins item to the inventory', () => {
    const state = withPurse(good.price * 2);
    buy(state, good.id);

    expect(state.inventory.some((i) => i.id === 'coins')).toBe(false);
  });
});
