// @vitest-environment jsdom
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { createInventoryPane } from './InventoryPane';
import { createDefaultState, type GameState } from '../room/gameState';
import { buy, SHOP_GOODS } from '../room/shops';

// Contract (inventory purse): the backpack shows the purse amount in [data-purse] whenever it is
// opened, so a coin find or a purchase is visible the next time the boy looks in his backpack.

let state: GameState;

beforeEach(() => {
  document.body.replaceChildren();
  state = createDefaultState();
});

describe('backpack purse', () => {
  it('shows the purse amount when opened', () => {
    state.purse = 7;
    const pane = createInventoryPane({ state });
    document.body.replaceChildren(pane.root);
    pane.open();
    expect(pane.root.querySelector('[data-purse]')!.textContent).toMatch(/\b7\b/);
  });

  it('shows the current amount after the purse changes', () => {
    state.purse = 7;
    const pane = createInventoryPane({ state });
    document.body.replaceChildren(pane.root);
    pane.open();
    pane.close();
    state.purse = 2;
    pane.open();
    const text = pane.root.querySelector('[data-purse]')!.textContent ?? '';
    expect(text).toMatch(/\b2\b/);
    expect(text).not.toMatch(/\b7\b/);
  });

  it('shows a zero purse as zero, not as missing', () => {
    const pane = createInventoryPane({ state });
    document.body.replaceChildren(pane.root);
    pane.open();
    expect(pane.root.querySelector('[data-purse]')!.textContent).toMatch(/\b0\b/);
  });
});

// Contract (bought items): a good bought in a shop shows its picture in the backpack. The picture is
// the good's file in the shop art folder, public/art/shop/<icon>.webp, or in the item art folder,
// public/art/items/<icon>.png.

const ART_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../public/art');
const pictureMatch = (icon: string) => new RegExp(`(^|/)art/(shop/${icon}\\.webp|items/${icon}\\.png)$`);
const pictureExists = (icon: string) =>
  existsSync(join(ART_DIR, 'shop', `${icon}.webp`)) || existsSync(join(ART_DIR, 'items', `${icon}.png`));

describe('backpack pictures for bought goods', () => {
  it('shows the picture of a bought good', () => {
    state.purse = 100;
    const cocoa = SHOP_GOODS.find((g) => g.id === 'hot-cocoa')!;
    buy(state, cocoa.id);
    const pane = createInventoryPane({ state });
    document.body.replaceChildren(pane.root);
    pane.open();
    const src = pane.root.querySelector(`[data-item="${cocoa.id}"] img`)?.getAttribute('src') ?? '';
    expect(src).toMatch(pictureMatch(cocoa.icon));
  });

  it('finds a picture in the shop or item art folder for every good sold', () => {
    state.purse = 1000;
    for (const g of SHOP_GOODS) buy(state, g.id);
    const pane = createInventoryPane({ state });
    document.body.replaceChildren(pane.root);
    pane.open();
    for (const g of SHOP_GOODS) {
      const src = pane.root.querySelector(`[data-item="${g.id}"] img`)?.getAttribute('src') ?? '';
      expect(src, `${g.id} picture`).toMatch(pictureMatch(g.icon));
      expect(pictureExists(g.icon), `${g.id} file exists`).toBe(true);
    }
  });
});
