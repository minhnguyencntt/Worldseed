import { describe, expect, it } from 'vitest';
import { STORAGE_KEY, createStateStore, loadState, type StorageLike } from './gameState';
import { askAboutRoad } from './interactions';

// Contract (asking the neighbour about the long road):
//  - askAboutRoad(target) takes a StateStore or a GameState and returns { text }.
//  - Every call returns the exact answer ROAD_ANSWER, whether or not it was asked before.
//  - The first ask records ROAD_ANSWER in state.journal exactly once. Later asks change
//    neither the journal nor any other state.
//  - The asked state is saved, so after save and reload the journal still holds the answer
//    exactly once.
//  - A version 2 save made before this change has no asked value; it still loads with its
//    progress intact (it is not reset to a fresh game) and counts as not asked.

const ROAD_ANSWER =
  'The long road runs past the far hills. I walked it once. Pack warm bread, and start early.';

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

/** A version 2 save from before the neighbour rule: the boy is in the garden with a planted, watered sprout. */
const OLD_SAVE_BEFORE_ROAD = JSON.stringify({
  version: 2,
  started: true,
  world: 'boys-room',
  screen: 'garden',
  position: { x: 165, y: 105 },
  facing: 'down',
  doorUnlocked: true,
  dialogueLine: '',
  looted: ['chest:key'],
  lookedUnder: ['bed'],
  opened: ['window'],
  inventory: [{ id: 'key', name: 'Brass key', description: 'Opens something.', icon: 'key' }],
  purse: 4,
  journal: ['Woke up in my room.', 'Stepped outside', 'Planted a seed in the soil patch.'],
  patch: 'planted',
  pot: 'empty',
  backpackOpened: true,
  watered: true,
});

const countIn = (lines: string[], line: string) => lines.filter((l) => l === line).length;

describe('asking the neighbour about the long road', () => {
  it('returns the answer on both calls and the saved journal holds it exactly once after reload', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      s.started = true;
    });
    expect(store.state.started).toBe(true);

    const first = askAboutRoad(store).text;
    const second = askAboutRoad(store).text;
    expect(first).toBe(ROAD_ANSWER);
    expect(second).toBe(ROAD_ANSWER);

    const reloaded = createStateStore(storage).state;
    expect(reloaded.started).toBe(true);
    expect(countIn(reloaded.journal, ROAD_ANSWER)).toBe(1);
    expect(reloaded.journal).toEqual(store.state.journal);
  });

  it('a version 2 save from before this change loads with its progress intact', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_BEFORE_ROAD);
    const loaded = loadState(storage);

    expect(loaded.started).toBe(true);
    expect(loaded.screen).toBe('garden');
    expect(loaded.position).toEqual({ x: 165, y: 105 });
    expect(loaded.doorUnlocked).toBe(true);
    // The save has the seed planted, so the Backpack counts as emptied.
    expect([...loaded.looted]).toEqual(['chest:key', 'backpack']);
    expect([...loaded.lookedUnder]).toEqual(['bed']);
    expect([...loaded.opened]).toEqual(['window']);
    expect(loaded.inventory.map((i) => i.id)).toEqual(['key']);
    expect(loaded.purse).toBe(9);
    expect(loaded.journal).toEqual([
      'Woke up in my room.',
      'Stepped outside',
      'Planted a seed in the soil patch.',
    ]);
    expect(loaded.patch).toBe('planted');
    expect(loaded.backpackOpened).toBe(true);
    expect(loaded.watered).toBe(true);
  });

  it('asking in a version 2 save from before this change journals the answer once and keeps progress', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_BEFORE_ROAD);
    const store = createStateStore(storage);
    const before = store.state.journal.length;

    expect(askAboutRoad(store).text).toBe(ROAD_ANSWER);
    expect(askAboutRoad(store).text).toBe(ROAD_ANSWER);

    const reloaded = createStateStore(storage).state;
    expect(reloaded.journal).toHaveLength(before + 1);
    expect(countIn(reloaded.journal, ROAD_ANSWER)).toBe(1);
    expect(reloaded.patch).toBe('planted');
    expect(reloaded.watered).toBe(true);
  });
});
