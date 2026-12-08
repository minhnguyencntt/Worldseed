import { describe, expect, it } from 'vitest';
import {
  SCREEN_IDS,
  STORAGE_KEY,
  createDefaultState,
  createStateStore,
  greenPathOpen,
  loadState,
  saveState,
  type GameState,
  type StorageLike,
} from './gameState';
import { askAboutRoad, inspectFallenLantern, takeSeedBag } from './interactions';
import { useItem } from './items';

// Contract (Green Forest rules, saved in the version 2 game):
//  - 'forest' is a saved screen. A save on it reloads on the forest with its position and facing.
//  - greenPathOpen(state) is true only when the boy has the map (the bed's map was taken from under
//    the bed, saved in `lookedUnder`) AND has asked the neighbour about the long road (`askedAboutRoad`).
//    It is derived from those saved facts; it stays open after the map is used or removed.
//  - takeSeedBag(target) puts the seed bag (item id 'seed-bag') into the backpack once. Taking it
//    again adds nothing, also after a save and reload. The bag has no USE action.
//  - inspectFallenLantern(target) returns exactly the boy's line for the fallen lantern.
//  - Saves are version 2. Saves without the new facts still load, and the green path is closed for them.

const BAG_ID = 'seed-bag';
const LANTERN_LINE = 'A lantern by the trail. I wonder who walked home this way.';
const MAP = { id: 'map', name: 'Map', description: 'A folded map of the Known world, with a green mark far away.', icon: 'map' };
const SEED = { id: 'seed', name: 'Seed', description: 'A seed for the soil patch.', icon: 'seed' };
const SEED_BAG = { id: BAG_ID, name: 'Seed bag', description: 'A small bag of seeds.', icon: 'seed-bag' };

function makeStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
  } satisfies StorageLike & { data: Map<string, string> };
}

const bagCount = (s: GameState) => s.inventory.filter((i) => i.id === BAG_ID).length;

/*
 * Copies of version 2 save data. None of these are a real save.
 * BASE is a version 2 save from before the Green Forest: no lookedUnder map fact beyond what it
 * lists, no askedAboutRoad, no forest. Each case below is BASE with the facts it needs.
 */
const BASE_SAVE = {
  version: 2,
  started: true,
  world: 'boys-room',
  screen: 'room',
  position: { x: 125, y: 105 },
  facing: 'down',
  doorUnlocked: true,
  dialogueLine: '',
  looted: ['bed'],
  lookedUnder: [] as string[],
  opened: [],
  inventory: [] as unknown[],
  purse: 3,
  parcels: 0,
  journal: ['Searched Bed', 'Looted Bed: Coins'],
  patch: 'empty',
  pot: 'empty',
  backpackOpened: true,
  watered: false,
  harvested: false,
  snowmanBuilt: false,
  askedAboutRoad: false,
  weatherTurn: 0,
  mapMarkFollowed: false,
  questsPaid: [],
  villageFrom: 'winter-garden',
};

const ROAD_ANSWER =
  'The long road runs past the far hills. I walked it once. Pack warm bread, and start early.';

const NEITHER_SAVE = { ...BASE_SAVE };
const MAP_ONLY_SAVE = { ...BASE_SAVE, lookedUnder: ['bed'], inventory: [MAP] };
const DIRECTIONS_ONLY_SAVE = {
  ...BASE_SAVE,
  askedAboutRoad: true,
  journal: [...BASE_SAVE.journal, ROAD_ANSWER],
};
const BOTH_SAVE = {
  ...BASE_SAVE,
  lookedUnder: ['bed'],
  inventory: [MAP],
  askedAboutRoad: true,
  journal: [...BASE_SAVE.journal, 'Looked under Bed: Map', ROAD_ANSWER],
};
/** Both facts, with the map used up: the map is no longer in the inventory. */
const MAP_USED_SAVE = { ...BASE_SAVE, lookedUnder: ['bed'], inventory: [], askedAboutRoad: true };

/** A save as the game wrote it, with the given overrides applied. */
const saveWith = (base: object, over: Record<string, unknown> = {}) =>
  JSON.stringify({ ...base, ...over });

const storageWith = (json: string) => {
  const storage = makeStorage();
  storage.setItem(STORAGE_KEY, json);
  return storage;
};

describe('green path: open only with the map and the neighbour\'s directions', () => {
  it.each([
    ['neither the map nor the directions', NEITHER_SAVE, false],
    ['the map only', MAP_ONLY_SAVE, false],
    ['the directions only', DIRECTIONS_ONLY_SAVE, false],
    ['both the map and the directions', BOTH_SAVE, true],
  ])('a save with %s', (_label, save, open) => {
    expect(greenPathOpen(loadState(storageWith(JSON.stringify(save))))).toBe(open);
  });

  it('stays open after the map is used up, when the directions were asked', () => {
    expect(greenPathOpen(loadState(storageWith(JSON.stringify(MAP_USED_SAVE))))).toBe(true);
  });

  it('stays closed after the map is used up, when the directions were not asked', () => {
    const save = { ...MAP_USED_SAVE, askedAboutRoad: false };
    expect(greenPathOpen(loadState(storageWith(JSON.stringify(save))))).toBe(false);
  });

  it('opens once the boy asks about the road with the map already found, and the save keeps it', () => {
    const storage = storageWith(JSON.stringify(MAP_ONLY_SAVE));
    expect(greenPathOpen(loadState(storage))).toBe(false);

    askAboutRoad(createStateStore(storage));

    expect(greenPathOpen(loadState(storage))).toBe(true);
  });

  it('asking the neighbour persists the answer as asked in the save', () => {
    const storage = storageWith(JSON.stringify(NEITHER_SAVE));
    askAboutRoad(createStateStore(storage));
    expect(loadState(storage).askedAboutRoad).toBe(true);
  });

  it('a fresh game has the green path closed', () => {
    expect(greenPathOpen(createDefaultState())).toBe(false);
  });
});

describe('seed bag: collected once into the backpack', () => {
  it('picking up the seed bag twice adds it once', () => {
    const store = createStateStore(makeStorage());
    takeSeedBag(store);
    takeSeedBag(store);
    expect(bagCount(store.state)).toBe(1);
  });

  it('picking up the seed bag again after a save and reload adds nothing', () => {
    const storage = makeStorage();
    takeSeedBag(createStateStore(storage));
    takeSeedBag(createStateStore(storage));
    expect(bagCount(loadState(storage))).toBe(1);
  });

  it('the seed bag has no USE action: using it changes nothing and is not used', () => {
    const state = createDefaultState();
    state.inventory = [{ ...SEED_BAG }];
    const before = structuredClone(state);
    expect(useItem(state, BAG_ID, 'soil-patch').used).toBe(false);
    expect(state).toEqual(before);
  });

  it('the seed bag is its own item, not the seed', () => {
    const store = createStateStore(makeStorage());
    takeSeedBag(store);
    expect(store.state.inventory.some((i) => i.id === 'seed')).toBe(false);
    expect(bagCount(store.state)).toBe(1);
  });
});

describe('forest: a saved screen', () => {
  it('lists the forest among the saved screens', () => {
    expect(SCREEN_IDS).toContain('forest');
  });

  it('a forest save round-trips through save and load with position, facing and the bag taken', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      s.started = true;
      s.screen = 'forest';
      s.position = { x: 88, y: 120 };
      s.facing = 'up';
    });
    takeSeedBag(store);

    const reloaded = loadState(storage);
    expect(reloaded.screen).toBe('forest');
    expect(reloaded.position).toEqual({ x: 88, y: 120 });
    expect(reloaded.facing).toBe('up');
    expect(reloaded.started).toBe(true);
    expect(bagCount(reloaded)).toBe(1);
  });

  it('a forest save reloads on the forest, not a fresh game, and keeps the bag taken', () => {
    const storage = makeStorage();
    const state = createDefaultState();
    state.started = true;
    state.screen = 'forest';
    state.position = { x: 60, y: 90 };
    state.facing = 'left';
    state.inventory = [{ ...SEED_BAG }];
    saveState(state, storage);

    const reloaded = loadState(storage);
    expect(reloaded.screen).toBe('forest');
    expect(reloaded.started).toBe(true);
    expect(reloaded.facing).toBe('left');
    expect(bagCount(reloaded)).toBe(1);

    takeSeedBag(createStateStore(storage));
    expect(bagCount(loadState(storage))).toBe(1);
  });

  it('a hand-written version 2 forest save loads on the forest', () => {
    const storage = storageWith(
      saveWith(BASE_SAVE, {
        screen: 'forest',
        position: { x: 70, y: 100 },
        facing: 'right',
        inventory: [SEED_BAG],
      }),
    );
    const loaded = loadState(storage);
    expect(loaded.screen).toBe('forest');
    expect(loaded.position).toEqual({ x: 70, y: 100 });
    expect(loaded.facing).toBe('right');
    expect(bagCount(loaded)).toBe(1);
  });
});

describe('fallen lantern: inspecting it returns the boy\'s line', () => {
  it('returns exactly the lantern line', () => {
    const store = createStateStore(makeStorage());
    expect(inspectFallenLantern(store).text).toBe(LANTERN_LINE);
  });

  it('returns the same line on a plain game state', () => {
    expect(inspectFallenLantern(createDefaultState()).text).toBe(LANTERN_LINE);
  });
});

describe('version 2 saves from before the Green Forest still load', () => {
  it('an old save without the new facts loads with its screen, position and inventory kept', () => {
    const storage = storageWith(
      saveWith(BASE_SAVE, { inventory: [SEED], screen: 'garden', position: { x: 140, y: 110 } }),
    );
    const loaded = loadState(storage);
    expect(loaded.started).toBe(true);
    expect(loaded.screen).toBe('garden');
    expect(loaded.position).toEqual({ x: 140, y: 110 });
    expect(loaded.inventory.map((i) => i.id)).toEqual(['seed']);
    expect(loaded.journal).toEqual(BASE_SAVE.journal);
  });

  it('an old save without the new facts has the green path closed and the bag not taken', () => {
    const loaded = loadState(storageWith(saveWith(BASE_SAVE)));
    expect(greenPathOpen(loaded)).toBe(false);
    expect(bagCount(loaded)).toBe(0);
  });

  it('an old save without the new facts can still take the seed bag', () => {
    const storage = storageWith(saveWith(BASE_SAVE));
    takeSeedBag(createStateStore(storage));
    expect(bagCount(loadState(storage))).toBe(1);
  });

  it('an old save with the map and the directions opens the green path on load', () => {
    expect(greenPathOpen(loadState(storageWith(JSON.stringify(BOTH_SAVE))))).toBe(true);
  });

  it('an old save is not reset to a fresh game', () => {
    const loaded = loadState(storageWith(saveWith(BASE_SAVE, { purse: 7 })));
    expect(loaded.started).toBe(true);
    expect(loaded.purse).toBe(7);
  });
});
