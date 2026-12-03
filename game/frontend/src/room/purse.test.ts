// @vitest-environment jsdom
import { describe, expect, it, beforeEach } from 'vitest';
import { createDefaultState, createStateStore, loadState, saveState, STORAGE_KEY } from './gameState';
import { loot, search } from './interactions';
import { boysRoom } from './rooms/boysRoom';
import type { Room } from './types';

// Contract (purse):
//  - GameState has a numeric `purse`, 0 on a fresh game.
//  - A coin find is a loot entry with a `coins` amount. Looting it adds the amount to
//    `purse` and adds no inventory item.
//  - Saves carry `purse`. Old (version 2) saves with 'coins' inventory items load with those
//    items counted into the purse (at least one per item) and removed from the inventory.
//  - Reset gives purse 0 and screen 'room'.
//  - The saved screen can be 'village' as well as 'room'.

function makeStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
  };
}

const coinFind = {
  id: 'coins',
  name: 'Coins',
  description: 'A small handful of copper and silver coins.',
  icon: 'coins',
  coins: 4,
};

const room: Room = {
  id: 'coin-room',
  name: 'Coin Room',
  width: 320,
  height: 180,
  blocked: [],
  objects: [
    {
      id: 'bed',
      name: 'Bed',
      position: { x: 10, y: 10 },
      inspect: 'A bed.',
      search: 'A few coins are under the blanket.',
      loot: [coinFind],
    },
  ],
};

const oldCoins = (n: number) =>
  Array.from({ length: n }, () => ({
    id: 'coins',
    name: 'Coins',
    description: 'A small handful of copper and silver coins.',
    icon: 'coins',
  }));

const oldSave = (inventory: unknown[]) =>
  JSON.stringify({
    version: 2,
    started: true,
    world: 'boys-room',
    screen: 'room',
    position: { x: 160, y: 130 },
    facing: 'down',
    doorUnlocked: false,
    dialogueLine: '',
    looted: [],
    inventory,
    journal: [],
  });

// A new game starts with a seed; these cases start from an empty backpack.
const freshState = () => {
  const s = createDefaultState();
  s.inventory = [];
  return s;
};

describe('fresh game purse', () => {
  it('starts with an empty purse', () => {
    expect(freshState().purse).toBe(0);
  });
});

describe('coin find looting', () => {
  beforeEach(() => localStorage.clear());

  it('adds the coin amount to the purse and adds no coins item to the inventory', () => {
    const state = freshState();
    search(room, state, 'bed');
    loot(room, state, 'bed');

    expect(state.purse).toBe(4);
    expect(state.inventory.some((i) => i.id === 'coins')).toBe(false);
    expect(state.inventory).toEqual([]);
  });

  it('adds nothing when the same coin find is looted again', () => {
    const state = freshState();
    search(room, state, 'bed');
    loot(room, state, 'bed');
    loot(room, state, 'bed');

    expect(state.purse).toBe(4);
    expect(state.inventory.some((i) => i.id === 'coins')).toBe(false);
  });

  it('the boy\'s bed and pillow hold coin finds in the boys room', () => {
    for (const id of ['bed', 'pillow']) {
      const object = boysRoom.objects.find((o) => o.id === id)!;
      const coinEntries = object.loot.filter((l) => l.id === 'coins');
      expect(coinEntries.length, `${id} coin find`).toBe(1);
      expect(coinEntries[0].coins, `${id} coin amount`).toBeGreaterThan(0);
    }
  });

  it('loots the boys room bed into the purse with no coins item', () => {
    const state = freshState();
    search(boysRoom, state, 'bed');
    loot(boysRoom, state, 'bed');

    const amount = boysRoom.objects.find((o) => o.id === 'bed')!.loot[0].coins!;
    expect(state.purse).toBe(amount);
    expect(state.inventory.some((i) => i.id === 'coins')).toBe(false);
  });
});

describe('purse save round trip', () => {
  it('keeps the purse amount when saved and loaded', () => {
    const storage = makeStorage();
    const state = freshState();
    state.purse = 17;
    saveState(state, storage);
    expect(loadState(storage).purse).toBe(17);
  });
});

describe('old save migration', () => {
  it('counts coins items in an old save into the purse', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, oldSave(oldCoins(2)));
    const loaded = loadState(storage);

    expect(loaded.purse).toBeGreaterThanOrEqual(2);
  });

  it('removes the coins items from the loaded inventory', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, oldSave(oldCoins(2)));
    const loaded = loadState(storage);

    expect(loaded.inventory.some((i) => i.id === 'coins')).toBe(false);
  });

  it('keeps the other inventory items while migrating', () => {
    const letter = { id: 'letter', name: 'Letter', description: 'A sealed letter.', icon: 'letter' };
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, oldSave([letter, ...oldCoins(1)]));
    const loaded = loadState(storage);

    expect(loaded.inventory.map((i) => i.id)).toEqual(['letter']);
    expect(loaded.purse).toBeGreaterThanOrEqual(1);
  });

  it('an old save with no coins items loads with an empty purse', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, oldSave([]));
    expect(loadState(storage).purse).toBe(0);
  });
});

describe('reset', () => {
  it('gives purse 0 and the room screen', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      s.purse = 9;
      s.screen = 'village';
    });
    store.reset();

    expect(store.state.purse).toBe(0);
    expect(store.state.screen).toBe('room');
  });
});

describe('saved screen', () => {
  it('saves and loads the village screen', () => {
    const storage = makeStorage();
    const state = freshState();
    state.screen = 'village';
    saveState(state, storage);
    expect(loadState(storage).screen).toBe('village');
  });

  it('still saves and loads the room screen', () => {
    const storage = makeStorage();
    const state = freshState();
    state.screen = 'room';
    saveState(state, storage);
    expect(loadState(storage).screen).toBe('room');
  });
});
