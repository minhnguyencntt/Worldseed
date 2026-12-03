import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createDefaultState, type GameState } from './gameState';
import { buy, SHOP_GOODS, SHOPS } from './shops';

// Contract (shops.ts):
//  - SHOPS: at least three shops, each { id, name, goods } where goods is the shop's list of
//    priced goods. Shop ids are unique. The three shops are the hot cocoa shop, the skates and
//    sleds shop and the souvenir shop (matched by name below).
//  - SHOP_GOODS: every good from every shop in SHOPS, flattened. Each good is
//    { id, name, description, icon, price } with a whole, positive price and unique ids.
//    `icon` names the good's picture: the file public/art/shop/<icon>.webp.
//  - buy(state, goodId) returns { bought }.
//      * Unknown goods, or a purse smaller than the price, are refused: bought false and the
//        state (purse, inventory, everything else) is unchanged.
//      * Otherwise the price is taken from the purse and the good is added to the inventory.

const good = SHOP_GOODS[0];

// A new game now starts with a seed, so these shop cases start from an empty backpack.
const withPurse = (purse: number): GameState => ({ ...createDefaultState(), purse, inventory: [] });

const SHOP_ART_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../public/art/shop');

/** The picture file for a good: icon names are files in the shop art folder. */
const iconFile = (icon: string) => join(SHOP_ART_DIR, `${icon}.webp`);

const priceOf = (id: string) => {
  const g = SHOP_GOODS.find((x) => x.id === id);
  if (!g) throw new Error(`no good named ${id}`);
  return g.price;
};

describe('shops', () => {
  it('has at least three shops', () => {
    expect(SHOPS.length).toBeGreaterThanOrEqual(3);
  });

  it('has a hot cocoa shop, a skates and sleds shop and a souvenir shop', () => {
    const names = SHOPS.map((s) => s.name.toLowerCase());
    expect(names.some((n) => /cocoa/.test(n))).toBe(true);
    expect(names.some((n) => /skate|sled/.test(n))).toBe(true);
    expect(names.some((n) => /souvenir/.test(n))).toBe(true);
  });

  it('has unique shop ids', () => {
    const ids = SHOPS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('gives every shop at least two goods', () => {
    for (const s of SHOPS) {
      expect(s.goods.length, `${s.id} goods`).toBeGreaterThanOrEqual(2);
    }
  });

  it('lists every shop good in SHOP_GOODS', () => {
    const fromShops = SHOPS.flatMap((s) => s.goods.map((g) => g.id)).sort();
    expect(SHOP_GOODS.map((g) => g.id).sort()).toEqual(fromShops);
  });

  it('gives every good a picture file that exists', () => {
    for (const g of SHOP_GOODS) {
      expect(existsSync(iconFile(g.icon)), `${g.id} icon ${g.icon}`).toBe(true);
    }
  });

  it('gives every shop a good costing 5 coins or less', () => {
    for (const s of SHOPS) {
      expect(
        s.goods.some((g) => g.price <= 5),
        `${s.id} has a good costing 5 or less`,
      ).toBe(true);
    }
  });

  it('gives every shop a good costing more than 5 coins', () => {
    for (const s of SHOPS) {
      expect(
        s.goods.some((g) => g.price > 5),
        `${s.id} has a good costing more than 5`,
      ).toBe(true);
    }
  });

  it('keeps the lantern at 5 coins and the wool scarf at 8 coins', () => {
    expect(priceOf('lantern')).toBe(5);
    expect(priceOf('wool-scarf')).toBe(8);
  });
});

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
