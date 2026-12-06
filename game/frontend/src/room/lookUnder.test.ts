// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createDefaultState,
  createStateStore,
  loadState,
  STORAGE_KEY,
  type GameState,
  type StorageLike,
} from './gameState';
import { isEmpty, loot, lookUnder, search } from './interactions';
import { createItem } from './items';
import { boysRoom } from './rooms/boysRoom';

// Contract (LOOK UNDER on the bed):
//  - lookUnder(room, state, objectId) returns { text, items }.
//  - On the boys room bed, `text` is the boy's short line every time it is chosen.
//    `items` holds the map just taken: one map the first time, none after that.
//  - The map is a LootItem with id 'map', a name, a description and the icon 'map'.
//  - Only the bed has LOOK UNDER. Any other object gives no items and changes nothing.
//  - The map is tracked apart from the bed's coin loot: taking either one first leaves the
//    other available, and the bed stays searchable and lootable for its coins.
//  - Saves stay at version 2. A save without the map state loads with the map not taken,
//    including one where the bed's coin was already taken.

const BED = 'bed';

function makeStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
  };
}

// A new game starts with an empty backpack; the cases below count only what LOOK UNDER and the coins add.
const freshState = (): GameState => createDefaultState();

const maps = (s: GameState) => s.inventory.filter((i) => i.id === 'map');
const coinItems = (s: GameState) => s.inventory.filter((i) => i.id === 'coins');

/** One sentence, non-empty, and no longer than a short line. */
function isShortLine(text: string): boolean {
  const t = text.trim();
  const sentences = t.split(/[.!?]+\s*/).filter((x) => x.trim()).length;
  return t.length > 0 && t.length <= 120 && sentences === 1;
}

describe('LOOK UNDER: the bed only', () => {
  const others = boysRoom.objects.map((o) => o.id).filter((id) => id !== BED);

  it('the bed has a look under action that gives the map', () => {
    const state = freshState();
    const result = lookUnder(boysRoom, state, BED);
    expect(result.items.map((i) => i.id)).toEqual(['map']);
  });

  it.each(others)('%s gives no map and changes nothing', (id) => {
    const state = freshState();
    const before = structuredClone(state);
    const result = lookUnder(boysRoom, state, id);
    expect(result.items).toEqual([]);
    expect(state).toEqual(before);
  });
});

describe('LOOK UNDER: the boy says a short line', () => {
  it('gives a short line the first time', () => {
    expect(isShortLine(lookUnder(boysRoom, freshState(), BED).text)).toBe(true);
  });

  it('still gives a short line when chosen again', () => {
    const state = freshState();
    lookUnder(boysRoom, state, BED);
    expect(isShortLine(lookUnder(boysRoom, state, BED).text)).toBe(true);
  });
});

describe('the map item', () => {
  it('is a named, described item with the map icon', () => {
    const state = freshState();
    const [map] = lookUnder(boysRoom, state, BED).items;
    expect(map.id).toBe('map');
    expect(map.name.trim().length).toBeGreaterThan(0);
    expect(map.description.trim().length).toBeGreaterThan(0);
    expect(map.icon).toBe('map');
  });

  it('goes into the backpack as one map', () => {
    const state = freshState();
    lookUnder(boysRoom, state, BED);
    expect(maps(state)).toHaveLength(1);
    expect(maps(state)[0].icon).toBe('map');
  });
});

describe('LOOK UNDER: the map is given once', () => {
  it('a second and third choice give no map and leave exactly one in the backpack', () => {
    const state = freshState();
    lookUnder(boysRoom, state, BED);
    const second = lookUnder(boysRoom, state, BED);
    const third = lookUnder(boysRoom, state, BED);
    expect(second.items).toEqual([]);
    expect(third.items).toEqual([]);
    expect(maps(state)).toHaveLength(1);
  });

  it('leaves the seed the boy already holds in the backpack', () => {
    const state = freshState();
    state.inventory.push(createItem('seed'));
    lookUnder(boysRoom, state, BED);
    lookUnder(boysRoom, state, BED);
    expect(state.inventory.map((i) => i.id).sort()).toEqual(['map', 'seed']);
  });
});

describe('take orders: coin and map on a new game', () => {
  it('coin first, then the map: each taken once', () => {
    const state = freshState();
    search(boysRoom, state, BED);
    expect(loot(boysRoom, state, BED).items.map((i) => i.id)).toEqual(['coins']);
    expect(state.purse).toBe(3);

    expect(lookUnder(boysRoom, state, BED).items.map((i) => i.id)).toEqual(['map']);
    expect(maps(state)).toHaveLength(1);
    expect(state.purse).toBe(6);
    expect(coinItems(state)).toHaveLength(0);

    expect(loot(boysRoom, state, BED)).toEqual({ items: [], empty: true });
    expect(lookUnder(boysRoom, state, BED).items).toEqual([]);
    expect(maps(state)).toHaveLength(1);
    expect(state.purse).toBe(6);
  });

  it('the map first, then the coin: each taken once', () => {
    const state = freshState();
    expect(lookUnder(boysRoom, state, BED).items.map((i) => i.id)).toEqual(['map']);
    expect(isEmpty(boysRoom, state, BED)).toBe(false);

    search(boysRoom, state, BED);
    expect(loot(boysRoom, state, BED).items.map((i) => i.id)).toEqual(['coins']);
    expect(state.purse).toBe(6);
    expect(maps(state)).toHaveLength(1);
    expect(coinItems(state)).toHaveLength(0);
    expect(isEmpty(boysRoom, state, BED)).toBe(true);

    expect(lookUnder(boysRoom, state, BED).items).toEqual([]);
    expect(loot(boysRoom, state, BED)).toEqual({ items: [], empty: true });
    expect(maps(state)).toHaveLength(1);
    expect(state.purse).toBe(6);
  });

  it('taking the map does not make the bed empty for its coins', () => {
    const state = freshState();
    lookUnder(boysRoom, state, BED);
    expect(isEmpty(boysRoom, state, BED)).toBe(false);
    search(boysRoom, state, BED);
    expect(loot(boysRoom, state, BED).items).toHaveLength(1);
  });
});

describe('saved game: LOOK UNDER state is kept after reload', () => {
  let storage: ReturnType<typeof makeStorage>;
  beforeEach(() => {
    storage = makeStorage();
  });

  it('the map taken before reload is not given again after it', () => {
    const store = createStateStore(storage);
    lookUnder(boysRoom, store, BED);

    const reloaded = createStateStore(storage);
    expect(maps(reloaded.state)).toHaveLength(1);
    const again = lookUnder(boysRoom, reloaded, BED);
    expect(again.items).toEqual([]);
    expect(isShortLine(again.text)).toBe(true);
    expect(maps(reloaded.state)).toHaveLength(1);
  });

  it('a coin and the map both taken survive reload, each once', () => {
    const store = createStateStore(storage);
    search(boysRoom, store, BED);
    loot(boysRoom, store, BED);
    lookUnder(boysRoom, store, BED);

    const reloaded = createStateStore(storage);
    expect(reloaded.state.purse).toBe(6);
    expect(maps(reloaded.state)).toHaveLength(1);
    expect(loot(boysRoom, reloaded, BED).items).toEqual([]);
    expect(lookUnder(boysRoom, reloaded, BED).items).toEqual([]);
    expect(maps(reloaded.state)).toHaveLength(1);
    expect(reloaded.state.purse).toBe(6);
  });

  it('the save stays at version 2', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    lookUnder(boysRoom, store, BED);
    expect(JSON.parse(storage.data.get(STORAGE_KEY)!).version).toBe(2);
  });

  it('a new game after reset gives the map again', () => {
    const store = createStateStore(storage);
    lookUnder(boysRoom, store, BED);
    store.reset();
    expect(lookUnder(boysRoom, store, BED).items.map((i) => i.id)).toEqual(['map']);
    expect(maps(store.state)).toHaveLength(1);
  });
});

describe('old version 2 save with the coin already taken', () => {
  // Written before the map existed: version 2, the bed's coin taken, no map state at all.
  const oldSave = JSON.stringify({
    version: 2,
    started: true,
    world: 'boys-room',
    screen: 'room',
    position: { x: 125, y: 105 },
    facing: 'down',
    doorUnlocked: false,
    dialogueLine: '',
    looted: ['bed'],
    inventory: [
      {
        id: 'seed',
        name: 'Seed',
        description: 'A seed for the soil patch.',
        icon: 'seed',
      },
    ],
    purse: 3,
    journal: ['Searched Bed', 'Looted Bed: Coins'],
    patch: 'empty',
    backpackOpened: false,
  });

  it('loads as a started game with the coin still taken', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, oldSave);
    const loaded = loadState(storage);
    expect(loaded.started).toBe(true);
    expect(loaded.position).toEqual({ x: 125, y: 105 });
    expect(loaded.looted.has('bed')).toBe(true);
    expect(loaded.purse).toBe(3);
    expect(isEmpty(boysRoom, loaded, BED)).toBe(true);
  });

  it('the map is not taken: LOOK UNDER gives one map, then a short line only', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, oldSave);
    const store = createStateStore(storage);

    const first = lookUnder(boysRoom, store, BED);
    expect(first.items.map((i) => i.id)).toEqual(['map']);
    expect(isShortLine(first.text)).toBe(true);

    const reloaded = createStateStore(storage);
    const second = lookUnder(boysRoom, reloaded, BED);
    expect(second.items).toEqual([]);
    expect(isShortLine(second.text)).toBe(true);
    expect(maps(reloaded.state)).toHaveLength(1);
  });

  it('the coin stays taken and is not given again', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, oldSave);
    const store = createStateStore(storage);
    lookUnder(boysRoom, store, BED);
    expect(loot(boysRoom, store, BED)).toEqual({ items: [], empty: true });
    expect(store.state.purse).toBe(6);
  });
});
