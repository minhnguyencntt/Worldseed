import { describe, expect, it } from 'vitest';
import {
  STORAGE_KEY,
  createDefaultState,
  createStateStore,
  loadState,
  type StorageLike,
} from './gameState';
import { water } from './interactions';
import { QUESTS, isQuestDone } from './quests';

// Contract (watering the sprout in the indoor flower pot):
//  - water(target, 'pot') waters the pot sprout when a seed is planted in the flower pot
//    (state.pot === 'planted'). It takes a StateStore or a GameState and returns { text }.
//  - Watering the pot sets state.watered to true, the same saved value the garden watering sets,
//    so the water-seed quest is completed by either. The first watering returns the boy's first
//    line and journals it once; watering again returns the short repeat line and changes neither
//    the watered value nor the journal.
//  - The water-seed quest pays its coins once, through the one quest payment path. Saving,
//    reloading and watering again add nothing.
//  - With the flower pot empty, water(target, 'pot') changes nothing: no state, journal or purse
//    change, and the quest stays unfinished.
//  - Garden watering, water(target) with no pot argument, is unchanged: it needs a planted garden
//    patch and completes the same quest.
//  - A version 2 save with the seed in the pot, from before the watered field, loads without a
//    version bump or a fresh game, and its pot sprout can be watered.

const WATER_SEED_REWARD = QUESTS.find((q) => q.id === 'water-seed')?.reward ?? 0;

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

/** A version 2 save: the seed is planted in the indoor flower pot, the quest is unfinished. */
const OLD_SAVE_WITH_POT_SPROUT = JSON.stringify({
  version: 2,
  started: true,
  screen: 'room',
  position: { x: 160, y: 130 },
  facing: 'down',
  doorUnlocked: false,
  dialogueLine: '',
  looted: [],
  lookedUnder: [],
  opened: [],
  inventory: [],
  purse: 0,
  journal: ['Woke up in my room.', 'Planted the seed in the flower pot.'],
  patch: 'empty',
  pot: 'planted',
  backpackOpened: true,
});

/** A version 2 save: the seed is planted in the garden soil patch, the quest is unfinished. */
const OLD_SAVE_WITH_GARDEN_SPROUT = JSON.stringify({
  version: 2,
  started: true,
  screen: 'garden',
  position: { x: 165, y: 105 },
  facing: 'down',
  doorUnlocked: true,
  dialogueLine: '',
  looted: [],
  lookedUnder: [],
  opened: [],
  inventory: [],
  purse: 0,
  journal: ['Woke up in my room.', 'Stepped outside', 'Planted a seed in the soil patch.'],
  patch: 'planted',
  pot: 'empty',
  backpackOpened: true,
});

/** A version 2 save with an empty flower pot and an empty soil patch. */
const SAVE_WITH_EMPTY_POT = JSON.stringify({
  version: 2,
  started: true,
  screen: 'room',
  position: { x: 160, y: 130 },
  facing: 'down',
  doorUnlocked: false,
  dialogueLine: '',
  looted: [],
  lookedUnder: [],
  opened: [],
  inventory: [],
  purse: 0,
  journal: ['Woke up in my room.'],
  patch: 'empty',
  pot: 'empty',
  backpackOpened: true,
});

const countIn = (lines: string[], line: string) => lines.filter((l) => l === line).length;

describe('watering the sprout in the flower pot', () => {
  it('an old save with the seed in the pot loads with the pot planted and the quest unfinished', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_POT_SPROUT);
    const loaded = loadState(storage);
    expect(loaded.started).toBe(true);
    expect(loaded.pot).toBe('planted');
    expect(loaded.watered).toBe(false);
    expect(loaded.purse).toBe(0);
    expect(isQuestDone(loaded, 'water-seed')).toBe(false);
  });

  it('the first pot watering saves the sprout as watered and completes the water-seed quest', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_POT_SPROUT);
    const store = createStateStore(storage);
    water(store, 'pot');
    expect(store.state.watered).toBe(true);
    expect(isQuestDone(store.state, 'water-seed')).toBe(true);
  });

  it('the first pot watering returns the boy\'s first line and journals it once', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_POT_SPROUT);
    const store = createStateStore(storage);
    const before = store.state.journal.length;
    const { text } = water(store, 'pot');
    expect(text.trim().length).toBeGreaterThan(0);
    expect(store.state.journal).toHaveLength(before + 1);
    expect(countIn(store.state.journal, text)).toBe(1);
  });

  it('pays the water-seed coins exactly once across watering, save and reload', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_POT_SPROUT);
    const store = createStateStore(storage);

    water(store, 'pot');
    expect(store.state.purse).toBe(WATER_SEED_REWARD);
    expect(store.state.questsPaid.has('water-seed')).toBe(true);

    const reloaded = createStateStore(storage);
    expect(reloaded.state.purse).toBe(WATER_SEED_REWARD);
    expect(reloaded.state.watered).toBe(true);
    expect(isQuestDone(reloaded.state, 'water-seed')).toBe(true);

    water(reloaded, 'pot');
    expect(reloaded.state.purse).toBe(WATER_SEED_REWARD);

    const reloadedAgain = createStateStore(storage).state;
    expect(reloadedAgain.purse).toBe(WATER_SEED_REWARD);
  });

  it('the pot sprout is watered after a reload of the old save and the quest pays once', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_POT_SPROUT);
    const loadedFirst = createStateStore(storage);
    water(loadedFirst, 'pot');
    const reloaded = createStateStore(storage);
    const { text } = water(reloaded, 'pot');
    expect(text.trim().length).toBeGreaterThan(0);
    expect(reloaded.state.watered).toBe(true);
    expect(reloaded.state.purse).toBe(WATER_SEED_REWARD);
    expect(reloaded.state.pot).toBe('planted');
  });

  it('watering the pot again returns a short repeat line and changes neither the journal nor the purse', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_POT_SPROUT);
    const store = createStateStore(storage);
    const first = water(store, 'pot').text;
    const journalAfterFirst = [...store.state.journal];
    const purseAfterFirst = store.state.purse;

    const again = water(store, 'pot').text;
    expect(again.trim().length).toBeGreaterThan(0);
    expect(again).not.toBe(first);
    expect(again.length).toBeLessThan(first.length);
    expect(store.state.journal).toEqual(journalAfterFirst);
    expect(store.state.purse).toBe(purseAfterFirst);
  });
});

describe('watering an empty flower pot', () => {
  it('changes nothing in the state, the journal or the purse', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, SAVE_WITH_EMPTY_POT);
    const store = createStateStore(storage);
    expect(store.state.pot).toBe('empty');
    const before = structuredClone(store.state);
    water(store, 'pot');
    expect(store.state).toEqual(before);
    expect(store.state.watered).toBe(false);
    expect(store.state.purse).toBe(0);
  });

  it('completes nothing and pays nothing, including after a reload', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, SAVE_WITH_EMPTY_POT);
    const store = createStateStore(storage);
    water(store, 'pot');
    water(store, 'pot');
    const reloaded = createStateStore(storage).state;
    expect(isQuestDone(reloaded, 'water-seed')).toBe(false);
    expect(reloaded.questsPaid.has('water-seed')).toBe(false);
    expect(reloaded.purse).toBe(0);
    expect(reloaded.journal).toEqual(['Woke up in my room.']);
  });

  it('a planted garden patch does not water an empty pot', () => {
    const state = { ...createDefaultState(), patch: 'planted' as const, pot: 'empty' as const };
    const before = structuredClone(state);
    water(state, 'pot');
    expect(state).toEqual(before);
    expect(state.watered).toBe(false);
  });
});

describe('garden watering is unchanged', () => {
  it('watering the garden sprout still completes the water-seed quest and pays once', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_GARDEN_SPROUT);
    const store = createStateStore(storage);
    water(store);
    expect(store.state.watered).toBe(true);
    expect(isQuestDone(store.state, 'water-seed')).toBe(true);
    expect(store.state.purse).toBe(WATER_SEED_REWARD);

    water(store);
    const reloaded = createStateStore(storage).state;
    expect(reloaded.purse).toBe(WATER_SEED_REWARD);
    expect(reloaded.watered).toBe(true);
  });

  it('garden watering with an empty pot is not affected by the pot', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_GARDEN_SPROUT);
    const store = createStateStore(storage);
    const { text } = water(store);
    expect(text.trim().length).toBeGreaterThan(0);
    expect(store.state.pot).toBe('empty');
  });
});
