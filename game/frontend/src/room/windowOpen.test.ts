// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createStateStore, STORAGE_KEY, type GameState, type StorageLike } from './gameState';
import { openWindow } from './interactions';
import { boysRoom } from './rooms/boysRoom';

// Contract (opening the boy's room window):
//  - openWindow(room, state, objectId) returns { text }.
//  - On the boys room window, `text` is exactly the boy's line every time the window is opened.
//  - The first opening records the line in the journal. Later openings, before or after a
//    reload, return the line again but add nothing more to the journal.
//  - Opening never changes the feather's looted state or the inventory.
//  - Saves stay at version 2. An existing version 2 save loads, with or without the feather.

const WINDOW = 'window';
const LINE = 'I opened the window. Look at all those birds!';

function makeStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
  } satisfies StorageLike & { data: Map<string, string> };
}

const seedItem = {
  id: 'seed',
  name: 'Seed',
  description: 'A seed for the soil patch.',
  icon: 'seed',
};

// No blue feather exists in the room data yet, so the saves model it as the looted id and the
// inventory item 'blue-feather'. Opening must leave both exactly as they were.
const featherItem = {
  id: 'blue-feather',
  name: 'Blue Feather',
  description: 'A blue feather.',
  icon: 'blue-feather',
};

/** A version 2 save written before the window could be opened: no window state at all. */
const oldSave = (featherLooted: boolean) =>
  JSON.stringify({
    version: 2,
    started: true,
    world: 'boys-room',
    screen: 'room',
    position: { x: 125, y: 105 },
    facing: 'down',
    doorUnlocked: false,
    dialogueLine: '',
    looted: featherLooted ? ['blue-feather'] : [],
    inventory: featherLooted ? [seedItem, featherItem] : [seedItem],
    purse: 0,
    journal: [],
    patch: 'empty',
    backpackOpened: false,
  });

/** What opening must leave alone: the feather's looted state and the inventory. */
const snapshot = (s: GameState) => ({
  feathered: s.looted.has('blue-feather'),
  looted: [...s.looted].sort(),
  inventory: structuredClone(s.inventory),
});

const lineEntries = (s: GameState) => s.journal.filter((line) => line === LINE);

describe.each([
  ['not yet looted', false],
  ['already looted', true],
])('opening the window from an old save with the blue feather %s', (_label, featherLooted) => {
  it('gives the line every time, across a reload, and journals it exactly once', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, oldSave(featherLooted));

    const store = createStateStore(storage);
    const before = snapshot(store.state);

    expect(openWindow(boysRoom, store, WINDOW).text).toBe(LINE);
    expect(openWindow(boysRoom, store, WINDOW).text).toBe(LINE);
    expect(openWindow(boysRoom, store, WINDOW).text).toBe(LINE);
    expect(lineEntries(store.state)).toHaveLength(1);

    const reloaded = createStateStore(storage);
    expect(openWindow(boysRoom, reloaded, WINDOW).text).toBe(LINE);

    expect(lineEntries(reloaded.state)).toHaveLength(1);
    expect(snapshot(reloaded.state)).toEqual(before);
  });
});
