// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openShopDialog } from './ShopDialog';
import { createDefaultState, type GameState } from '../room/gameState';
import { SHOP_GOODS } from '../room/shops';

// Contract (ShopDialog.ts):
//  - openShopDialog({ state, onChange?, onClose? }) opens a modal shop over the game and returns { root, close }.
//  - [data-shop-dialog] is the full-screen backdrop; [data-shop-panel] is the panel inside it.
//  - [data-shop-purse] shows the purse amount and follows it after every purchase.
//  - Each good is a button [data-good-id] holding a picture (img with a src), its name and its price.
//  - Tapping an affordable good buys it (see shops.buy): the price leaves the purse, the item goes
//    into the inventory, and onChange runs.
//  - Tapping an unaffordable good shows a kind refusal in [data-shop-message] and changes nothing.
//  - CLOSE, Escape and a tap on the backdrop close the dialog without buying, and remove its DOM.
//  - The backdrop blocks pointer input to the game behind it.

const cheapest = SHOP_GOODS.reduce((a, b) => (b.price < a.price ? b : a));

const backdrop = () => document.querySelector<HTMLElement>('[data-shop-dialog]');
const panel = () => document.querySelector<HTMLElement>('[data-shop-panel]')!;
const purseText = () => document.querySelector<HTMLElement>('[data-shop-purse]')!.textContent ?? '';
const message = () => document.querySelector<HTMLElement>('[data-shop-message]')?.textContent?.trim() ?? '';
const good = (id: string) => document.querySelector<HTMLButtonElement>(`[data-good-id="${id}"]`)!;
const closeButton = () =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim().toUpperCase() === 'CLOSE')!;

let state: GameState;

beforeEach(() => {
  document.body.replaceChildren();
  state = createDefaultState();
});

describe('shop dialog contents', () => {
  it('opens as a modal dialog over the game', () => {
    openShopDialog({ state });
    expect(backdrop()).not.toBeNull();
    expect(backdrop()!.style.position).toBe('fixed');
    expect(panel()).not.toBeNull();
  });

  it('lists every good with its picture, name and price', () => {
    openShopDialog({ state });
    expect(document.querySelectorAll('[data-good-id]')).toHaveLength(SHOP_GOODS.length);
    for (const g of SHOP_GOODS) {
      const row = good(g.id);
      expect(row, `${g.id} row`).not.toBeNull();
      const img = row.querySelector('img');
      expect(img, `${g.id} picture`).not.toBeNull();
      expect(img!.getAttribute('src')).toBeTruthy();
      expect(row.textContent).toContain(g.name);
      expect(row.textContent).toContain(String(g.price));
    }
  });

  it('shows the purse amount', () => {
    state.purse = 10;
    openShopDialog({ state });
    expect(purseText()).toMatch(/\b10\b/);
  });

  it('shows no refusal before anything is tapped', () => {
    openShopDialog({ state });
    expect(message()).toBe('');
  });
});

describe('buying with enough coins', () => {
  // The acceptance pattern: a purse of price + 6 buys the good and leaves 6.
  it('takes the price from the purse and leaves the rest', () => {
    state.purse = cheapest.price + 6;
    openShopDialog({ state });
    good(cheapest.id).click();
    expect(state.purse).toBe(6);
    expect(purseText()).toMatch(/\b6\b/);
  });

  it('puts the bought item into the inventory', () => {
    state.purse = cheapest.price + 6;
    openShopDialog({ state });
    good(cheapest.id).click();
    expect(state.inventory.map((i) => i.id)).toEqual([cheapest.id]);
  });

  it('tells the game when a purchase happened', () => {
    const onChange = vi.fn();
    state.purse = cheapest.price;
    openShopDialog({ state, onChange });
    good(cheapest.id).click();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('keeps the dialog open after a purchase', () => {
    state.purse = cheapest.price + 6;
    openShopDialog({ state });
    good(cheapest.id).click();
    expect(backdrop()).not.toBeNull();
  });
});

describe('buying with too few coins (refused)', () => {
  it('shows a kind refusal and does not add the item', () => {
    state.purse = cheapest.price - 1;
    openShopDialog({ state });
    good(cheapest.id).click();
    expect(message().length).toBeGreaterThan(0);
    expect(message()).not.toMatch(/error|fail|invalid|undefined|null|denied|cannot/i);
    expect(state.inventory).toEqual([]);
  });

  it('leaves the purse exactly as it was', () => {
    state.purse = cheapest.price - 1;
    openShopDialog({ state });
    good(cheapest.id).click();
    expect(state.purse).toBe(cheapest.price - 1);
    expect(purseText()).toMatch(new RegExp(`\\b${cheapest.price - 1}\\b`));
  });

  it('refuses an empty purse the same way', () => {
    state.purse = 0;
    openShopDialog({ state });
    good(cheapest.id).click();
    expect(message().length).toBeGreaterThan(0);
    expect(state.purse).toBe(0);
    expect(state.inventory).toEqual([]);
  });

  it('does not tell the game about a refused purchase', () => {
    const onChange = vi.fn();
    state.purse = 0;
    openShopDialog({ state, onChange });
    good(cheapest.id).click();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('closing the shop', () => {
  it('closes on CLOSE without buying anything', () => {
    const onClose = vi.fn();
    state.purse = cheapest.price + 6;
    openShopDialog({ state, onClose });
    closeButton().click();
    expect(backdrop()).toBeNull();
    expect(onClose).toHaveBeenCalled();
    expect(state.purse).toBe(cheapest.price + 6);
    expect(state.inventory).toEqual([]);
  });

  it('closes on Escape', () => {
    openShopDialog({ state });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(backdrop()).toBeNull();
  });

  it('closes on a tap on the backdrop', () => {
    openShopDialog({ state });
    backdrop()!.click();
    expect(backdrop()).toBeNull();
  });

  it('removes its DOM and listeners when closed, and closing again is harmless', () => {
    const d = openShopDialog({ state });
    d.close();
    d.close();
    expect(backdrop()).toBeNull();
    expect(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))).not.toThrow();
  });

  it('blocks pointer input to the game behind it', () => {
    const game = document.createElement('div');
    const onGameClick = vi.fn();
    game.addEventListener('click', onGameClick);
    document.body.appendChild(game);
    openShopDialog({ state });
    expect(backdrop()!.style.pointerEvents).not.toBe('none');
    backdrop()!.click();
    expect(onGameClick).not.toHaveBeenCalled();
  });
});
