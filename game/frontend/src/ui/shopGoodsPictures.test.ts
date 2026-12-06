// @vitest-environment jsdom
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultState, loadState, saveState, type GameState, type StorageLike } from '../room/gameState';
import { buy, SHOP_GOODS, SHOPS, type ShopGood } from '../room/shops';
import type { LootItem } from '../room/types';

// Contract: the Water Bottle and the Warm Coat show their own pictures (public/art/shop/<id>.webp)
// in the Souvenir Shop and in the Backpack, chosen by the item's identity, so a save that already
// owns them shows the same picture. Every picture address is built from the Vite base path, so it
// resolves under a non-root base such as /worldseed/. Every other good keeps its own picture.

const here = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(here, '../../public');
const NEW_PICTURE_GOODS = ['water-bottle', 'warm-coat'] as const;

const goodById = (id: string): ShopGood => SHOP_GOODS.find((g) => g.id === id)!;
const souvenirs = SHOPS.find((s) => s.id === 'souvenirs')!;

type ShopModule = typeof import('./ShopDialog');
type PaneModule = typeof import('./InventoryPane');

/**
 * Loads the UI modules as if the app were served under `base`. Their picture addresses are computed
 * from import.meta.env.BASE_URL when the module loads, so each base gets a fresh copy of them.
 */
async function loadUnderBase(base: string): Promise<{ shop: ShopModule; pane: PaneModule }> {
  vi.stubEnv('BASE_URL', base);
  vi.resetModules();
  const shop = await import('./ShopDialog');
  const pane = await import('./InventoryPane');
  return { shop, pane };
}

/** The file a picture address points to, found under public/ by dropping the base path. */
function publicFileFor(src: string, base: string): string {
  expect(src.startsWith(base), `${src} starts with the base path ${base}`).toBe(true);
  return join(PUBLIC_DIR, src.slice(base.length).split('?')[0]);
}

/** A picture file the browser can load: a non-empty WebP (RIFF....WEBP header). */
function expectLoadableWebp(file: string) {
  expect(existsSync(file), `${file} exists`).toBe(true);
  expect(statSync(file).size).toBeGreaterThan(0);
  const head = readFileSync(file).subarray(0, 12).toString('latin1');
  expect(head.startsWith('RIFF'), `${file} is RIFF`).toBe(true);
  expect(head.slice(8, 12), `${file} is WEBP`).toBe('WEBP');
}

let state: GameState;

beforeEach(() => {
  document.body.replaceChildren();
  state = createDefaultState();
  state.inventory = [];
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  document.body.replaceChildren();
});

describe('Souvenir Shop pictures', () => {
  for (const base of ['/', '/worldseed/']) {
    it(`shows a loadable picture for the Water Bottle and Warm Coat (base ${base})`, async () => {
      const { shop } = await loadUnderBase(base);
      state.purse = 100;
      const dialog = shop.openShopDialog({ state, shopId: souvenirs.id });
      for (const id of NEW_PICTURE_GOODS) {
        const img = document.querySelector<HTMLImageElement>(`[data-good-id="${id}"] img`);
        expect(img, `${id} picture`).not.toBeNull();
        const src = img!.getAttribute('src') ?? '';
        expect(src).toMatch(new RegExp(`art/shop/${id}\\.webp$`));
        expectLoadableWebp(publicFileFor(src, base));
      }
      dialog.close();
    });
  }

  it('keeps the picture of every other good in the shops', async () => {
    const { shop } = await loadUnderBase('/worldseed/');
    for (const s of SHOPS) {
      const dialog = shop.openShopDialog({ state, shopId: s.id });
      for (const g of s.goods) {
        const img = document.querySelector<HTMLImageElement>(`[data-good-id="${g.id}"] img`);
        expect(img, `${g.id} picture`).not.toBeNull();
        const src = img!.getAttribute('src') ?? '';
        expect(src.startsWith('/worldseed/'), `${g.id} under base`).toBe(true);
        expect(src).toMatch(new RegExp(`${g.icon}\\.(webp|png)$`));
        expect(existsSync(publicFileFor(src, '/worldseed/')) || src.includes('/art/items/'), `${g.id} file`).toBe(true);
      }
      dialog.close();
    }
  });

  it('keeps the prices and the buying behaviour of the two goods', () => {
    expect(goodById('water-bottle').price).toBe(3);
    expect(goodById('warm-coat').price).toBe(5);

    state.purse = 8;
    expect(buy(state, 'water-bottle').bought).toBe(true);
    expect(state.purse).toBe(5);
    expect(buy(state, 'warm-coat').bought).toBe(true);
    expect(state.purse).toBe(0);
    expect(state.inventory.map((i) => i.id)).toEqual(['water-bottle', 'warm-coat']);
    expect(buy(state, 'warm-coat').bought).toBe(false);
    expect(state.inventory).toHaveLength(2);
  });
});

describe('Backpack pictures', () => {
  for (const base of ['/', '/worldseed/']) {
    it(`shows the picture of a bought Water Bottle and Warm Coat (base ${base})`, async () => {
      const { pane } = await loadUnderBase(base);
      state.purse = 100;
      buy(state, 'water-bottle');
      buy(state, 'warm-coat');
      const backpack = pane.createInventoryPane({ state });
      document.body.appendChild(backpack.root);
      backpack.open();
      for (const id of NEW_PICTURE_GOODS) {
        const img = backpack.root.querySelector<HTMLImageElement>(`[data-item="${id}"] img`);
        expect(img, `${id} row picture`).not.toBeNull();
        const src = img!.getAttribute('src') ?? '';
        expect(src).toMatch(new RegExp(`art/shop/${id}\\.webp$`));
        expectLoadableWebp(publicFileFor(src, base));
      }
      backpack.destroy();
    });
  }

  it('shows the same picture for a save that already owned the goods', async () => {
    const { pane } = await loadUnderBase('/worldseed/');
    const store = new Map<string, string>();
    const storage: StorageLike = {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => void store.set(k, v),
      removeItem: (k) => void store.delete(k),
    };
    const owned = createDefaultState();
    owned.screen = 'village';
    owned.inventory = NEW_PICTURE_GOODS.map((id): LootItem => {
      const g = goodById(id);
      return { id: g.id, name: g.name, description: g.description, icon: g.icon };
    });
    saveState(owned, storage);
    const loaded = loadState(storage);
    expect(loaded.inventory.map((i) => i.id)).toEqual([...NEW_PICTURE_GOODS]);

    const backpack = pane.createInventoryPane({ state: loaded });
    document.body.appendChild(backpack.root);
    backpack.open();
    for (const id of NEW_PICTURE_GOODS) {
      const src = backpack.root.querySelector<HTMLImageElement>(`[data-item="${id}"] img`)?.getAttribute('src') ?? '';
      expect(src).toMatch(new RegExp(`art/shop/${id}\\.webp$`));
      expectLoadableWebp(publicFileFor(src, '/worldseed/'));
    }
    backpack.destroy();
  });
});
