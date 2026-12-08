import { describe, expect, it } from 'vitest';
import {
  STORAGE_KEY,
  createDefaultState,
  createStateStore,
  loadState,
  type StorageLike,
} from './gameState';
import { harvest } from './interactions';

// Contract (saving the harvested soil patch):
//  - A new game is not harvested (state.harvested === false).
//  - state.harvested is saved. A version 2 save from before the harvest field loads as not
//    harvested; it still loads as the same game, it is not reset to a fresh game.
//  - Reloading a harvested save keeps the patch empty and does not add a second carrot.

const CARROT_ID = 'carrot';

const carrotCount = (inventory: { id: string }[]) => inventory.filter((i) => i.id === CARROT_ID).length;

const makeStorage = (): StorageLike & { data: Map<string, string> } => {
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
};

/** A version 2 save from before the harvest field: the watered sprout is in the soil patch. */
const OLD_SAVE_WATERED_PATCH = JSON.stringify({
  version: 2,
  started: true,
  screen: 'garden',
  position: { x: 165, y: 105 },
  facing: 'down',
  doorUnlocked: true,
  dialogueLine: '',
  looted: ['chest:key'],
  lookedUnder: [],
  opened: [],
  inventory: [{ id: 'key', name: 'Brass key', description: 'Opens something.', icon: 'key' }],
  purse: 0,
  journal: ['Woke up in my room.', 'Stepped outside', 'Planted a seed in the soil patch.', 'I watered the sprout.'],
  patch: 'planted',
  pot: 'empty',
  backpackOpened: true,
  watered: true,
});

describe('harvested state defaults', () => {
  it('a new game is not harvested', () => {
    expect(createDefaultState().harvested).toBe(false);
  });

  it('an old save without the harvest field loads as not harvested', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WATERED_PATCH);
    const loaded = loadState(storage);
    expect(loaded.harvested).toBe(false);
  });

  it('an old save without the harvest field keeps its game and its watered sprout', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WATERED_PATCH);
    const loaded = loadState(storage);
    expect(loaded.started).toBe(true);
    expect(loaded.screen).toBe('garden');
    expect(loaded.patch).toBe('planted');
    expect(loaded.watered).toBe(true);
    expect(loaded.inventory.map((i) => i.id)).toEqual(['key']);
    expect(loaded.journal).toHaveLength(4);
  });

  it('an old save without the harvest field is not reset to a fresh game', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WATERED_PATCH);
    expect(loadState(storage)).not.toEqual(createDefaultState());
  });
});

describe('harvested state is saved', () => {
  it('a harvest is still there after save and reload: the patch reloads empty', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WATERED_PATCH);
    const store = createStateStore(storage);
    harvest(store);
    const reloaded = createStateStore(storage).state;
    expect(reloaded.patch).toBe('empty');
  });

  it('reloading a harvested save does not add a second carrot', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WATERED_PATCH);
    const store = createStateStore(storage);
    harvest(store);
    const reloaded = createStateStore(storage).state;
    expect(carrotCount(reloaded.inventory)).toBe(1);
    harvest(createStateStore(storage));
    expect(carrotCount(createStateStore(storage).state.inventory)).toBe(1);
  });

  it('a harvest made before reload keeps its carrot after reload', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WATERED_PATCH);
    harvest(createStateStore(storage));
    const reloaded = createStateStore(storage).state;
    expect(carrotCount(reloaded.inventory)).toBe(1);
  });
});
