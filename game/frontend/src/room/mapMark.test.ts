import { describe, expect, it } from 'vitest';
import { createStateStore, loadState, STORAGE_KEY, type StorageLike } from './gameState';
import { followMapMark, lookUnder } from './interactions';
import { boysRoom } from './rooms/boysRoom';

// Contract (following the green mark on the map):
//  - followMapMark(target) follows the green mark on the map. The target is a StateStore (saved on
//    every change) or a plain GameState (changed in place). It returns { text }.
//  - The first follow adds the discovery note to the Journey Log (the saved `journal`) exactly once.
//    Following the mark again, after a save and reload, adds nothing more.
//  - A save from before this change has no record of the mark being followed; it still loads, and
//    the mark counts as not followed.

const NOTE =
  'Followed the green mark on the map. It leads to the Old Seed Tree, at the end of the long road.';

const BED = 'bed';

function makeStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
  } satisfies StorageLike & { data: Map<string, string> };
}

const noteCount = (journal: string[]) => journal.filter((line) => line === NOTE).length;

/** Saves from before the mark was recorded: version 2, the map taken from under the bed, no mark state. */
const PRE_CHANGE_SAVE = JSON.stringify({
  version: 2,
  started: true,
  world: 'boys-room',
  screen: 'room',
  position: { x: 125, y: 105 },
  facing: 'down',
  doorUnlocked: false,
  dialogueLine: '',
  looted: ['bed'],
  lookedUnder: ['bed'],
  opened: [],
  inventory: [
    {
      id: 'seed',
      name: 'Seed',
      description: 'A seed for the soil patch.',
      icon: 'seed',
    },
    {
      id: 'map',
      name: 'Map',
      description: 'A folded map of the Known world, with a green mark far away.',
      icon: 'map',
    },
  ],
  purse: 3,
  journal: ['Searched Bed', 'Looted Bed: Coins', 'Looked under Bed: Map'],
  patch: 'empty',
  pot: 'empty',
  backpackOpened: true,
  watered: false,
  askedAboutRoad: false,
  weatherTurn: 0,
});

/** Writes a current save with the map found and the mark not yet followed. */
function writeCurrentSaveWithMap(storage: StorageLike): void {
  const store = createStateStore(storage);
  store.update((s) => {
    s.started = true;
    s.backpackOpened = true;
  });
  lookUnder(boysRoom, store, BED);
}

/** Writes a save from before this change, with the map found and the mark not yet followed. */
function writePreChangeSaveWithMap(storage: StorageLike): void {
  storage.setItem(STORAGE_KEY, PRE_CHANGE_SAVE);
}

describe.each([
  ['a current save', writeCurrentSaveWithMap],
  ['a save from before this change', writePreChangeSaveWithMap],
] as const)('following the green mark: %s', (_label, writeSave) => {
  it('follows the mark, saves, reloads and follows it again; the save loads and the note is there once', () => {
    const storage = makeStorage();
    writeSave(storage);
    expect(noteCount(loadState(storage).journal)).toBe(0);

    // First follow, on a store loaded from the save; following saves the game.
    followMapMark(createStateStore(storage));

    // The saved game reloads with the map still found and the note written once.
    const saved = loadState(storage);
    expect(saved.started).toBe(true);
    expect(saved.inventory.some((i) => i.id === 'map')).toBe(true);
    expect(noteCount(saved.journal)).toBe(1);

    // Following the mark again after the reload adds nothing, and the save still loads.
    followMapMark(createStateStore(storage));
    const afterAgain = loadState(storage);
    expect(afterAgain.started).toBe(true);
    expect(afterAgain.inventory.some((i) => i.id === 'map')).toBe(true);
    expect(noteCount(afterAgain.journal)).toBe(1);
  });
});
