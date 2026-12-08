import { describe, expect, it } from 'vitest';
import {
  STORAGE_KEY,
  createDefaultState,
  createStateStore,
  loadState,
  type GameState,
  type StorageLike,
} from './gameState';
import { talkToRanger } from './interactions';
import { CARROT_ITEM, MAP_ITEM } from './items';

// Contract (the ranger handover):
//  - talkToRanger(target) is the boy talking to the ranger. The target is a StateStore (saved on
//    every change) or a plain GameState (changed in place). It returns { text }.
//  - With 0, 1 or 2 carrots in the backpack the reply states how many carrots are still needed
//    (3 minus the carrots held), and the backpack, coins and handover are unchanged.
//  - With 3 or more carrots the first talk removes exactly three carrots, adds one compass item
//    (id 'compass') to the backpack, and records the handover. All of it is one state update.
//  - After the handover, talking again takes and gives nothing, even with three or more carrots held.
//  - The handover is kept by save and reload: the compass stays, the ranger gives nothing more.
//  - Coins never change through the handover.
//  - A save from before the handover has no record of it; it still loads, and the ranger can be
//    handed carrots as normal.

const CARROT_ID = 'carrot';
const COMPASS_ID = 'compass';
const MAP_ID = 'map';
const BED = 'bed';

const WORDS: Record<number, string> = { 1: 'one', 2: 'two', 3: 'three' };

function makeStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

const carrots = (n: number) => Array.from({ length: n }, () => ({ ...CARROT_ITEM }));
const countOf = (inventory: { id: string }[], id: string) => inventory.filter((i) => i.id === id).length;
const carrotCount = (s: GameState) => countOf(s.inventory, CARROT_ID);
const compassCount = (s: GameState) => countOf(s.inventory, COMPASS_ID);

/** A new game holding the given carrots and the map (taken from under the bed). */
function playerWith(storage: StorageLike, n: number) {
  const store = createStateStore(storage);
  store.update((s) => {
    s.lookedUnder.add(BED);
    s.inventory.push({ ...MAP_ITEM }, ...carrots(n));
  });
  return store;
}

/** Adds carrots to a store's backpack. */
function addCarrots(store: ReturnType<typeof createStateStore>, n: number): void {
  store.update((s) => {
    s.inventory.push(...carrots(n));
  });
}

/** Version 2 save from before the ranger handover: the map is held and three carrots are in the backpack. */
const OLD_SAVE_WITH_CARROTS = JSON.stringify({
  version: 2,
  started: true,
  world: 'boys-room',
  screen: 'garden',
  position: { x: 165, y: 105 },
  facing: 'down',
  doorUnlocked: true,
  dialogueLine: '',
  looted: ['bed'],
  lookedUnder: ['bed'],
  opened: [],
  inventory: [
    { id: 'map', name: 'Map', description: 'A folded map of the Known world, with a green mark far away.', icon: 'map' },
    { id: 'carrot', name: 'Carrot', description: 'A carrot pulled from the soil patch.', icon: 'carrot' },
    { id: 'carrot', name: 'Carrot', description: 'A carrot pulled from the soil patch.', icon: 'carrot' },
    { id: 'carrot', name: 'Carrot', description: 'A carrot pulled from the soil patch.', icon: 'carrot' },
  ],
  purse: 3,
  journal: ['Looked under Bed: Map', 'I pulled a carrot from the soil patch.'],
  patch: 'empty',
  pot: 'empty',
  backpackOpened: true,
  watered: false,
  harvested: true,
  askedAboutRoad: false,
});

describe('ranger: talking with too few carrots', () => {
  it.each([0, 1, 2])('with %i carrots, the reply says how many are still needed', (n) => {
    const store = playerWith(makeStorage(), n);
    const { text } = talkToRanger(store);
    const needed = 3 - n;
    expect(text).toMatch(new RegExp(`\\b(${needed}|${WORDS[needed]})\\b`, 'i'));
  });

  it.each([0, 1, 2])('with %i carrots, the backpack is unchanged', (n) => {
    const store = playerWith(makeStorage(), n);
    const before = structuredClone(store.state.inventory);
    talkToRanger(store);
    expect(store.state.inventory).toEqual(before);
  });

  it.each([0, 1, 2])('with %i carrots, no compass is given and no coins change', (n) => {
    const store = playerWith(makeStorage(), n);
    const purse = store.state.purse;
    talkToRanger(store);
    expect(compassCount(store.state)).toBe(0);
    expect(store.state.purse).toBe(purse);
  });

  it('after a short talk, a later talk with three carrots still hands the carrots over', () => {
    const store = playerWith(makeStorage(), 2);
    talkToRanger(store);
    addCarrots(store, 1);
    talkToRanger(store);
    expect(carrotCount(store.state)).toBe(0);
    expect(compassCount(store.state)).toBe(1);
  });
});

describe('ranger: talking with three or more carrots', () => {
  it('with exactly three carrots, removes all three and adds one compass', () => {
    const store = playerWith(makeStorage(), 3);
    talkToRanger(store);
    expect(carrotCount(store.state)).toBe(0);
    expect(compassCount(store.state)).toBe(1);
  });

  it('with more than three carrots, removes exactly three and leaves the rest', () => {
    const store = playerWith(makeStorage(), 5);
    talkToRanger(store);
    expect(carrotCount(store.state)).toBe(2);
    expect(compassCount(store.state)).toBe(1);
  });

  it('keeps the other items in the backpack', () => {
    const store = playerWith(makeStorage(), 3);
    talkToRanger(store);
    expect(countOf(store.state.inventory, MAP_ID)).toBe(1);
  });

  it('gives the compass and takes the carrots in one state update', () => {
    const store = playerWith(makeStorage(), 3);
    let updates = 0;
    const counted = {
      get state() {
        return store.state;
      },
      update(change: (s: GameState) => void) {
        updates += 1;
        store.update(change);
      },
      reset() {
        store.reset();
      },
    };
    talkToRanger(counted);
    expect(updates).toBe(1);
    expect(compassCount(store.state)).toBe(1);
    expect(carrotCount(store.state)).toBe(0);
  });

  it('changes no coins', () => {
    const store = playerWith(makeStorage(), 3);
    const purse = store.state.purse;
    talkToRanger(store);
    expect(store.state.purse).toBe(purse);
  });

  it('gives a reply that is not empty and is not cut short', () => {
    const store = playerWith(makeStorage(), 3);
    const { text } = talkToRanger(store);
    expect(text.trim().length).toBeGreaterThan(0);
    expect(text).not.toMatch(/…|\.\.\.$/);
  });

  it('works on a plain game state as well as a store', () => {
    const state = createDefaultState();
    state.inventory.push(...carrots(3));
    talkToRanger(state);
    expect(carrotCount(state)).toBe(0);
    expect(compassCount(state)).toBe(1);
  });
});

describe('ranger: talking again', () => {
  it('takes and gives nothing on a second talk', () => {
    const store = playerWith(makeStorage(), 3);
    talkToRanger(store);
    const before = structuredClone(store.state);
    talkToRanger(store);
    expect(store.state.inventory).toEqual(before.inventory);
    expect(store.state.purse).toBe(before.purse);
    expect(store.state.journal).toEqual(before.journal);
  });

  it('takes nothing when three or more carrots are held again after the handover', () => {
    const store = playerWith(makeStorage(), 3);
    talkToRanger(store);
    addCarrots(store, 3);
    talkToRanger(store);
    expect(carrotCount(store.state)).toBe(3);
  });

  it('gives no second compass after many talks', () => {
    const store = playerWith(makeStorage(), 3);
    talkToRanger(store);
    addCarrots(store, 3);
    talkToRanger(store);
    talkToRanger(store);
    talkToRanger(store);
    expect(compassCount(store.state)).toBe(1);
  });
});

describe('ranger: save and reload', () => {
  it('keeps the compass after a reload', () => {
    const storage = makeStorage();
    const store = playerWith(storage, 3);
    talkToRanger(store);
    expect(compassCount(loadState(storage))).toBe(1);
  });

  it('keeps the carrots taken after a reload', () => {
    const storage = makeStorage();
    const store = playerWith(storage, 4);
    talkToRanger(store);
    expect(carrotCount(loadState(storage))).toBe(1);
  });

  it('a talk after a reload takes and gives nothing more', () => {
    const storage = makeStorage();
    const first = playerWith(storage, 3);
    talkToRanger(first);
    addCarrots(first, 3);

    const reloaded = createStateStore(storage);
    talkToRanger(reloaded);
    expect(carrotCount(reloaded.state)).toBe(3);
    expect(compassCount(reloaded.state)).toBe(1);
  });

  it('a reload keeps the coins the boy had', () => {
    const storage = makeStorage();
    const store = playerWith(storage, 3);
    store.update((s) => {
      s.purse = 4;
    });
    talkToRanger(store);
    expect(loadState(storage).purse).toBe(4);
  });
});

describe('ranger: older saves', () => {
  it('an old save without the handover fields loads as the same game', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_CARROTS);
    const loaded = loadState(storage);
    expect(loaded.started).toBe(true);
    expect(loaded.screen).toBe('garden');
    expect(loaded.purse).toBe(6);
    expect(loaded.journal).toHaveLength(2);
    expect(countOf(loaded.inventory, MAP_ID)).toBe(1);
  });

  it('an old save without the handover is treated as not handed over', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_CARROTS);
    const store = createStateStore(storage);
    talkToRanger(store);
    expect(carrotCount(store.state)).toBe(0);
    expect(compassCount(store.state)).toBe(1);
  });

  it('a new game holds no compass', () => {
    expect(compassCount(createDefaultState())).toBe(0);
  });
});
