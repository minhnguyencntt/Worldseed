import { describe, expect, it } from 'vitest';
import {
  STORAGE_KEY,
  createStateStore,
  loadState,
  type StorageLike,
} from './gameState';
import { useCarrotAtSnowman } from './interactions';

// Contract (saving the built snowman):
//  - A built snowman is saved (state.snowmanBuilt === true) and is still built after a reload.
//  - Reloading a built save does not use up a carrot and does not build a second time.
//  - A save from before the snowman field loads with the snowman not built, and keeps its game.
//  - Tapping the spot without a carrot saves nothing as built.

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

/** A version 2 save from before the snowman field: the boy is in the winter garden with a carrot. */
const OLD_SAVE_WITH_CARROT = JSON.stringify({
  version: 2,
  started: true,
  world: 'winter-room',
  screen: 'garden',
  position: { x: 160, y: 130 },
  facing: 'down',
  doorUnlocked: true,
  dialogueLine: '',
  looted: ['chest:key'],
  lookedUnder: [],
  opened: [],
  inventory: [
    { id: 'carrot', name: 'Carrot', description: 'A carrot pulled from the soil patch.', icon: 'carrot' },
  ],
  purse: 0,
  journal: ['Woke up in my room.', 'Stepped outside', 'Pulled a carrot from the soil patch.'],
  patch: 'planted',
  pot: 'empty',
  backpackOpened: true,
  watered: true,
  harvested: true,
});

describe('snowman state defaults', () => {
  it('an old save without the snowman field loads as not built', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_CARROT);
    expect(loadState(storage).snowmanBuilt).toBe(false);
  });

  it('an old save without the snowman field keeps its game and its carrot', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_CARROT);
    const loaded = loadState(storage);
    expect(loaded.started).toBe(true);
    expect(loaded.harvested).toBe(true);
    expect(carrotCount(loaded.inventory)).toBe(1);
  });
});

describe('built snowman is saved', () => {
  it('building the snowman is saved, so the save records it', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_CARROT);
    useCarrotAtSnowman(createStateStore(storage));
    expect(loadState(storage).snowmanBuilt).toBe(true);
  });

  it('the carrot is gone from the saved inventory after building', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_CARROT);
    useCarrotAtSnowman(createStateStore(storage));
    expect(carrotCount(loadState(storage).inventory)).toBe(0);
  });

  it('a built snowman is still built after reload', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_CARROT);
    useCarrotAtSnowman(createStateStore(storage));
    const reloaded = createStateStore(storage).state;
    expect(reloaded.snowmanBuilt).toBe(true);
  });

  it('reloading a built save does not use up another carrot', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_CARROT);
    useCarrotAtSnowman(createStateStore(storage));
    const store = createStateStore(storage);
    store.update((s) => {
      s.inventory.push({ id: CARROT_ID, name: 'Carrot', description: 'A carrot pulled from the soil patch.', icon: 'carrot' });
    });
    useCarrotAtSnowman(createStateStore(storage));
    const reloaded = createStateStore(storage).state;
    expect(reloaded.snowmanBuilt).toBe(true);
    expect(carrotCount(reloaded.inventory)).toBe(1);
  });

  it('a hint with no carrot saves nothing as built', () => {
    const storage = makeStorage();
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...JSON.parse(OLD_SAVE_WITH_CARROT), inventory: [] }),
    );
    useCarrotAtSnowman(createStateStore(storage));
    expect(loadState(storage).snowmanBuilt).toBe(false);
  });
});
