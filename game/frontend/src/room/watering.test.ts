import { describe, expect, it } from 'vitest';
import {
  STORAGE_KEY,
  createDefaultState,
  createStateStore,
  loadState,
  type GameState,
  type StorageLike,
} from './gameState';
import { water } from './interactions';

// Contract (watering a garden sprout):
//  - water(target) takes a StateStore or a GameState and returns { text }.
//  - Watering while the garden patch holds a planted seed (patch === 'planted') sets
//    state.watered to true. The first watering returns the boy's first line and journals
//    that same line exactly once.
//  - Watering again returns a short repeat line (shorter than the first) and changes neither
//    state.watered nor the journal.
//  - With no seed planted in the garden (patch 'empty'), watering changes nothing.
//  - GameState.watered is saved. A version 2 save without it loads as not watered; the save
//    still loads, it is not reset to a fresh game.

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

/** A version 2 save from before the watered field: the seed is planted in the garden patch. */
const OLD_SAVE_WITH_SPROUT = JSON.stringify({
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
  journal: ['Woke up in my room.', 'Stepped outside', 'Planted a seed in the soil patch.'],
  patch: 'planted',
  pot: 'empty',
  backpackOpened: true,
});

const countIn = (lines: string[], line: string) => lines.filter((l) => l === line).length;

describe('watering a planted garden sprout', () => {
  it('an old save without the watered field loads with the sprout and as not watered', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_SPROUT);
    const loaded = loadState(storage);
    expect(loaded.started).toBe(true);
    expect(loaded.screen).toBe('garden');
    expect(loaded.patch).toBe('planted');
    expect(loaded.inventory.map((i) => i.id)).toEqual(['key']);
    expect(loaded.journal).toEqual(['Woke up in my room.', 'Stepped outside', 'Planted a seed in the soil patch.']);
    expect(loaded.watered).toBe(false);
  });

  it('the first watering saves the sprout as watered', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_SPROUT);
    const store = createStateStore(storage);
    water(store);
    expect(store.state.watered).toBe(true);
  });

  it('the first watering returns the boy\'s first line', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_SPROUT);
    const store = createStateStore(storage);
    const { text } = water(store);
    expect(text.trim().length).toBeGreaterThan(0);
  });

  it('the first watering records its line in the journal exactly once', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_SPROUT);
    const store = createStateStore(storage);
    const before = store.state.journal.length;
    const { text } = water(store);
    expect(store.state.journal).toHaveLength(before + 1);
    expect(countIn(store.state.journal, text)).toBe(1);
    expect(store.state.journal[store.state.journal.length - 1]).toBe(text);
  });

  it('watered and the first line are still there after save and reload', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_SPROUT);
    const store = createStateStore(storage);
    const { text } = water(store);
    const reloaded = createStateStore(storage).state;
    expect(reloaded.watered).toBe(true);
    expect(reloaded.patch).toBe('planted');
    expect(countIn(reloaded.journal, text)).toBe(1);
    expect(reloaded.journal).toEqual(store.state.journal);
  });

  it('watering again returns a short repeat line, not the first line', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_SPROUT);
    const store = createStateStore(storage);
    const first = water(store).text;
    const again = water(store).text;
    expect(again.trim().length).toBeGreaterThan(0);
    expect(again).not.toBe(first);
    expect(again.length).toBeLessThan(first.length);
  });

  it('watering again changes neither the watered state nor the journal', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_WITH_SPROUT);
    const store = createStateStore(storage);
    water(store);
    const journalAfterFirst = [...store.state.journal];

    water(store);
    expect(store.state.watered).toBe(true);
    expect(store.state.journal).toEqual(journalAfterFirst);

    water(store);
    expect(store.state.journal).toEqual(journalAfterFirst);
    const reloaded = createStateStore(storage).state;
    expect(reloaded.watered).toBe(true);
    expect(reloaded.journal).toEqual(journalAfterFirst);
  });
});

describe('watering with no seed planted in the garden', () => {
  it('changes nothing in the state, the journal or the watered value', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    expect(store.state.patch).toBe('empty');
    const before = structuredClone(store.state);
    water(store);
    expect(store.state).toEqual(before);
    expect(store.state.watered).toBe(false);
    expect(store.state.journal).toEqual([]);
  });

  it('a seed planted only in the flower pot does not water the garden', () => {
    const state: GameState = { ...createDefaultState(), pot: 'planted', patch: 'empty' };
    const before = structuredClone(state);
    water(state);
    expect(state).toEqual(before);
  });

  it('nothing is saved as watered after reload', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    water(store);
    const reloaded = createStateStore(storage).state;
    expect(reloaded.watered).toBe(false);
    expect(reloaded.journal).toEqual([]);
  });
});
