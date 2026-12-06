import { describe, expect, it } from 'vitest';
import {
  STATE_VERSION,
  STORAGE_KEY,
  backpackMarkerShown,
  createDefaultState,
  createStateStore,
  loadState,
  resetState,
  saveState,
  type GameState,
} from './gameState';
import { loot, search } from './interactions';
import { createItem, useItem } from './items';
import type { Room } from './types';
import { boysRoom } from './rooms/boysRoom';
import { winterRoom } from './rooms/winterRoom';

function makeStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
  };
}

const throwingStorage = () => ({
  getItem: (): string | null => {
    throw new Error('denied');
  },
  setItem: (): void => {
    throw new Error('quota');
  },
  removeItem: (): void => {
    throw new Error('denied');
  },
});

const sampleState = (): GameState => ({
  ...createDefaultState(),
  started: true,
  screen: 'garden',
  position: { x: 42, y: 77 },
  facing: 'left' as GameState['facing'],
  dialogueLine: 'The door is locked.',
  looted: new Set(['chest:key']),
  inventory: [{ id: 'key', name: 'Brass key', description: 'Opens something.', icon: 'key' }],
  journal: ['Woke up in my room.', 'Found a brass key in the chest.'],
});

/** The persisted JSON of a state, with the given overrides, for hand-made saves. */
const rawSave = (over: Record<string, unknown> = {}) => {
  const s = sampleState();
  return JSON.stringify({
    version: STATE_VERSION,
    started: s.started,
    screen: s.screen,
    position: s.position,
    facing: s.facing,
    dialogueLine: s.dialogueLine,
    looted: [...s.looted],
    inventory: s.inventory,
    journal: s.journal,
    ...over,
  });
};

describe('gameState load', () => {
  it('restores every field from current-version data', () => {
    const storage = makeStorage();
    const state = sampleState();
    saveState(state, storage);
    expect(loadState(storage)).toEqual(state);
  });

  it('restores every field from hand-written current-version JSON', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, rawSave());
    const loaded = loadState(storage);
    expect(loaded.started).toBe(true);
    expect(loaded.screen).toBe('garden');
    expect(loaded.position).toEqual({ x: 42, y: 77 });
    expect(loaded.facing).toBe('left');
    expect(loaded.dialogueLine).toBe('The door is locked.');
    expect(loaded.looted).toBeInstanceOf(Set);
    expect([...loaded.looted]).toEqual(['chest:key']);
    expect(loaded.inventory).toHaveLength(1);
    expect(loaded.journal).toHaveLength(2);
  });

  it('has a fresh game that is not started, in the room, with nothing collected', () => {
    const fresh = createDefaultState();
    expect(fresh.started).toBe(false);
    expect(fresh.screen).toBe('room');
    expect(fresh.looted.size).toBe(0);
    expect(fresh.inventory).toEqual([]);
    expect(fresh.journal).toEqual([]);
  });

  it('returns a fresh game when nothing is saved', () => {
    expect(loadState(makeStorage())).toEqual(createDefaultState());
  });

  it('returns a fresh game for old-version data', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, rawSave({ version: STATE_VERSION - 1 }));
    expect(loadState(storage)).toEqual(createDefaultState());
  });

  it('returns a fresh game for data without a version', () => {
    const storage = makeStorage();
    const data = JSON.parse(rawSave());
    delete data.version;
    storage.setItem(STORAGE_KEY, JSON.stringify(data));
    expect(loadState(storage)).toEqual(createDefaultState());
  });

  it('returns a fresh game for invalid JSON without throwing', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, '{not json');
    expect(() => loadState(storage)).not.toThrow();
    expect(loadState(storage)).toEqual(createDefaultState());
  });

  it('returns a fresh game when any field has the wrong type', () => {
    const bad: Record<string, unknown>[] = [
      { started: 'yes' },
      { screen: 'dungeon' },
      { screen: 7 },
      { position: 'here' },
      { position: { x: 'a', y: 2 } },
      { position: { x: 1 } },
      { facing: 5 },
      { dialogueLine: 12 },
      { looted: 'nope' },
      { looted: [1, 2] },
      { inventory: {} },
      { inventory: [{ id: 'x' }] },
      { patch: 'half' },
      { patch: 3 },
      { pot: 'half' },
      { pot: 3 },
      { journal: [1, 2] },
      { journal: 'text' },
    ];
    for (const over of bad) {
      const storage = makeStorage();
      storage.setItem(STORAGE_KEY, rawSave(over));
      let loaded!: GameState;
      expect(() => (loaded = loadState(storage)), JSON.stringify(over)).not.toThrow();
      expect(loaded, JSON.stringify(over)).toEqual(createDefaultState());
    }
  });

  it('returns a fresh game for wrongly-shaped JSON values', () => {
    for (const raw of ['42', 'null', '[]', '{}', '"text"', 'true']) {
      const storage = makeStorage();
      storage.setItem(STORAGE_KEY, raw);
      expect(loadState(storage), raw).toEqual(createDefaultState());
    }
  });

  it('never throws when storage throws, and returns a fresh game', () => {
    expect(() => loadState(throwingStorage())).not.toThrow();
    expect(loadState(throwingStorage())).toEqual(createDefaultState());
  });

  it('returns a new object each time so a fresh game is never shared', () => {
    const storage = makeStorage();
    const a = loadState(storage);
    const b = loadState(storage);
    expect(a).not.toBe(b);
    expect(a.looted).not.toBe(b.looted);
    expect(a.inventory).not.toBe(b.inventory);
    expect(a.journal).not.toBe(b.journal);
    expect(a.position).not.toBe(b.position);
    a.journal.push('changed');
    a.looted.add('x');
    a.position.x = 999;
    const c = loadState(storage);
    expect(c.journal).toEqual([]);
    expect(c.looted.size).toBe(0);
    expect(c.position).toEqual(createDefaultState().position);
    expect(createDefaultState()).not.toBe(createDefaultState());
  });
});

describe('gameState save and reset', () => {
  it('writes the state under the storage key with the current version', () => {
    const storage = makeStorage();
    saveState(sampleState(), storage);
    const raw = storage.getItem(STORAGE_KEY);
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw!).version).toBe(STATE_VERSION);
  });

  it('does not throw when storage throws on save or reset', () => {
    expect(() => saveState(sampleState(), throwingStorage())).not.toThrow();
    expect(() => resetState(throwingStorage())).not.toThrow();
  });

  it('reset deletes the saved key', () => {
    const storage = makeStorage();
    saveState(sampleState(), storage);
    expect(storage.data.has(STORAGE_KEY)).toBe(true);
    resetState(storage);
    expect(storage.data.has(STORAGE_KEY)).toBe(false);
    expect(loadState(storage)).toEqual(createDefaultState());
  });
});

describe('gameState store (save on change)', () => {
  it('starts from the saved state', () => {
    const storage = makeStorage();
    saveState(sampleState(), storage);
    expect(createStateStore(storage).state).toEqual(sampleState());
  });

  it('starts fresh and writes nothing until something changes', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    expect(store.state).toEqual(createDefaultState());
    expect(storage.data.has(STORAGE_KEY)).toBe(false);
  });

  it('saves every change to storage', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      s.started = true;
      s.journal.push('Woke up.');
    });
    expect(store.state.started).toBe(true);
    let saved = loadState(storage);
    expect(saved.started).toBe(true);
    expect(saved.journal).toEqual(['Woke up.']);

    store.update((s) => {
      s.looted.add('chest:key');
      s.position = { x: 5, y: 6 };
    });
    saved = loadState(storage);
    expect([...saved.looted]).toEqual(['chest:key']);
    expect(saved.position).toEqual({ x: 5, y: 6 });
    expect(saved.journal).toEqual(['Woke up.']);
  });

  it('keeps playing when storage throws on a change', () => {
    const store = createStateStore(throwingStorage());
    expect(() =>
      store.update((s) => {
        s.started = true;
      }),
    ).not.toThrow();
    expect(store.state.started).toBe(true);
  });

  it('reset deletes the save and returns to a fresh game', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      s.started = true;
    });
    expect(storage.data.has(STORAGE_KEY)).toBe(true);
    store.reset();
    expect(storage.data.has(STORAGE_KEY)).toBe(false);
    expect(store.state).toEqual(createDefaultState());
  });
});

describe('outside view as a saved screen', () => {
  it('saves and loads the outside screen', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      s.started = true;
      s.screen = 'outside';
    });
    expect(loadState(storage).screen).toBe('outside');
  });

  it('still loads a save made before the outside screen existed', () => {
    const storage = makeStorage();
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: STATE_VERSION,
        started: true,
        screen: 'room',
        position: { x: 10, y: 20 },
        facing: 'left',
        dialogueLine: 'HI',
        looted: ['a'],
        inventory: [],
        journal: ['x'],
      }),
    );
    const loaded = loadState(storage);
    expect(loaded.started).toBe(true);
    expect(loaded.screen).toBe('room');
    expect(loaded.position).toEqual({ x: 10, y: 20 });
  });

  it('falls back to a fresh game on an unknown screen name', () => {
    const storage = makeStorage();
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: STATE_VERSION,
        started: true,
        screen: 'moon',
        position: { x: 1, y: 2 },
        facing: 'down',
        dialogueLine: '',
        looted: [],
        inventory: [],
        journal: [],
      }),
    );
    expect(loadState(storage)).toEqual(createDefaultState());
  });
});


const lootRoom: Room = {
  id: 'test-room',
  name: 'Test Room',
  width: 320,
  height: 180,
  blocked: [],
  objects: [
    {
      id: 'bookshelf',
      name: 'Bookshelf',
      position: { x: 10, y: 10 },
      inspect: 'Dusty books.',
      search: 'A letter is tucked between two books.',
      searchEmpty: 'Only dust is left.',
      loot: [{ id: 'letter', name: 'Letter', description: 'A sealed letter.', icon: 'letter' }],
    },
  ],
};

describe('empty state across reload and START OVER', () => {
  const lootShelf = (storage: ReturnType<typeof makeStorage>) => {
    const store = createStateStore(storage);
    search(lootRoom, store, 'bookshelf');
    loot(lootRoom, store, 'bookshelf');
    return store;
  };

  it('still says empty after a reload', () => {
    const storage = makeStorage();
    lootShelf(storage);
    const reloaded = createStateStore(storage);
    expect(reloaded.state.looted.has('bookshelf')).toBe(true);
    expect(search(lootRoom, reloaded, 'bookshelf').text).toBe('Only dust is left.');
  });

  it('describes the items again after reset', () => {
    const storage = makeStorage();
    const store = lootShelf(storage);
    store.reset();
    expect(search(lootRoom, store, 'bookshelf').text).toBe('A letter is tucked between two books.');
    expect(search(lootRoom, createStateStore(storage), 'bookshelf').text).toBe(
      'A letter is tucked between two books.',
    );
  });

  it('a save with an invalid looted set loads fresh, so the items are searchable', () => {
    for (const bad of ['bookshelf', [1, 2], { bookshelf: true }, null]) {
      const storage = makeStorage();
      storage.setItem(STORAGE_KEY, rawSave({ looted: bad }));
      const state = loadState(storage);
      expect(state.looted.size).toBe(0);
      expect(search(lootRoom, state, 'bookshelf').text).toBe('A letter is tucked between two books.');
    }
  });
});

describe('door lock state', () => {
  const oldSave = (over: Record<string, unknown> = {}) => {
    const data = JSON.parse(rawSave(over));
    delete data.doorUnlocked;
    return JSON.stringify(data);
  };

  it('a fresh game has the door locked', () => {
    expect(createDefaultState().doorUnlocked).toBe(false);
  });

  it('reloads with the door still unlocked', () => {
    const storage = makeStorage();
    saveState({ ...sampleState(), doorUnlocked: true }, storage);
    expect(loadState(storage).doorUnlocked).toBe(true);
  });

  it('reloads with the door still locked', () => {
    const storage = makeStorage();
    saveState({ ...sampleState(), screen: 'room', doorUnlocked: false }, storage);
    expect(loadState(storage).doorUnlocked).toBe(false);
  });

  it('the saved door state wins over the location', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, rawSave({ screen: 'garden', doorUnlocked: false }));
    expect(loadState(storage).doorUnlocked).toBe(false);
  });

  it('START OVER locks the door and empties the inventory', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      s.doorUnlocked = true;
      s.inventory.push({ id: 'old-key', name: 'Old key', description: 'k', icon: 'old-key' });
    });
    store.reset();
    expect(store.state.doorUnlocked).toBe(false);
    // START OVER leaves the backpack with nothing in it; the seed is given again only by the backpack.
    expect(store.state.inventory).toEqual([]);
    expect(createStateStore(storage).state.doorUnlocked).toBe(false);
    expect(createStateStore(storage).state.inventory).toEqual([]);
  });

  it('an old save with the boy outside loads unlocked', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, oldSave({ screen: 'garden' }));
    expect(loadState(storage).doorUnlocked).toBe(true);
  });

  it('an old save with no sign he went out loads locked', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, oldSave({ screen: 'room' }));
    expect(loadState(storage).doorUnlocked).toBe(false);
  });

  it('an old save in the room with a garden object in the journal loads unlocked', () => {
    const storage = makeStorage();
    storage.setItem(
      STORAGE_KEY,
      oldSave({ screen: 'room', journal: ['Woke up in my room.', 'Inspected Garden Gate'] }),
    );
    expect(loadState(storage).doorUnlocked).toBe(true);
  });

  it('an old save on the outside screen loads unlocked', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, oldSave({ screen: 'outside' }));
    expect(loadState(storage).doorUnlocked).toBe(true);
  });

  it('an old save whose journal only has room entries stays locked', () => {
    const storage = makeStorage();
    storage.setItem(
      STORAGE_KEY,
      oldSave({ screen: 'room', journal: ['Inspected Door', 'Inspected Bookshelf', 'The door is locked.'] }),
    );
    expect(loadState(storage).doorUnlocked).toBe(false);
  });

  it('keeps the key and the unlocked door across reload and coming back in from the garden', () => {
    const storage = makeStorage();
    const key = { id: 'old-key', name: 'Old key', description: 'k', icon: 'old-key' };
    const store = createStateStore(storage);
    store.update((s) => {
      s.started = true;
      s.screen = 'garden';
      s.doorUnlocked = true;
      s.inventory = [key];
    });
    const reloaded = createStateStore(storage);
    expect(reloaded.state.doorUnlocked).toBe(true);
    expect(reloaded.state.inventory).toEqual([key]);
    reloaded.update((s) => {
      s.screen = 'room';
    });
    const again = loadState(storage);
    expect(again.screen).toBe('room');
    expect(again.doorUnlocked).toBe(true);
    expect(again.inventory).toEqual([key]);
  });

  it('an old save in the room whose journal says he stepped outside loads unlocked', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, oldSave({ screen: 'room', journal: ['Stepped outside'] }));
    expect(loadState(storage).doorUnlocked).toBe(true);
  });

  it('an old save in the room whose journal says he unlocked the door loads unlocked', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, oldSave({ screen: 'room', journal: ['Unlocked the door'] }));
    expect(loadState(storage).doorUnlocked).toBe(true);
  });

  it('an old save in the room whose journal says he looked outside loads unlocked', () => {
    const storage = makeStorage();
    storage.setItem(
      STORAGE_KEY,
      oldSave({ screen: 'room', journal: ['Looked out of the door'] }),
    );
    expect(loadState(storage).doorUnlocked).toBe(true);
  });

  it('an old save in the room with only a locked-door try in the journal stays locked', () => {
    const storage = makeStorage();
    storage.setItem(
      STORAGE_KEY,
      oldSave({ screen: 'room', journal: ['Tried the locked door', 'Tried the locked door'] }),
    );
    expect(loadState(storage).doorUnlocked).toBe(false);
  });

  it('an old save in the room with the key and no outside sign stays locked and keeps the key', () => {
    const storage = makeStorage();
    const key = { id: 'old-key', name: 'Old key', description: 'k', icon: 'old-key' };
    storage.setItem(
      STORAGE_KEY,
      oldSave({ screen: 'room', inventory: [key], journal: ['Found the old key on the table.'] }),
    );
    expect(loadState(storage).doorUnlocked).toBe(false);
    expect(loadState(storage).inventory).toEqual([key]);
  });
});

describe('gameState world', () => {
  it('a fresh game is in the boy\'s room', () => {
    expect(createDefaultState().world).toBe(boysRoom.id);
  });

  it('saves and restores a state saved in the winter world, with its position', () => {
    const storage = makeStorage();
    const state: GameState = {
      ...sampleState(),
      world: winterRoom.id,
      position: { x: 205, y: 143 },
    };
    saveState(state, storage);
    const loaded = loadState(storage);
    expect(loaded.world).toBe(winterRoom.id);
    expect(loaded.position).toEqual({ x: 205, y: 143 });
  });

  it('restores the winter world and position after a reload through the store', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      s.world = winterRoom.id;
      s.position = { x: 205, y: 143 };
    });
    const reloaded = createStateStore(storage).state;
    expect(reloaded.world).toBe(winterRoom.id);
    expect(reloaded.position).toEqual({ x: 205, y: 143 });
  });

  it('still loads an old save with no world field, defaulting to the room', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, rawSave());
    const loaded = loadState(storage);
    expect(loaded.started).toBe(true);
    expect(loaded.position).toEqual({ x: 42, y: 77 });
    expect(loaded.world).toBe(boysRoom.id);
  });

  it.each([
    ['an unknown world id', 'moon-base'],
    ['a number', 42],
    ['null', null],
    ['an object', { id: winterRoom.id }],
  ])('falls back to the room for %s', (_label, value) => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, rawSave({ world: value }));
    expect(loadState(storage).world).toBe(boysRoom.id);
  });
});

describe('gameState START OVER in the winter world', () => {
  it('after START OVER the state is the room at its spawn', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      s.world = winterRoom.id;
      s.position = { x: 205, y: 143 };
    });
    store.reset();
    expect(store.state.world).toBe(boysRoom.id);
    expect(store.state.position).toEqual(createDefaultState().position);
    expect(store.state).toEqual(createDefaultState());
    expect(storage.data.has(STORAGE_KEY)).toBe(false);
  });

  it('a reload after START OVER is still the room at its spawn', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      s.world = winterRoom.id;
    });
    store.reset();
    expect(createStateStore(storage).state.world).toBe(boysRoom.id);
  });
});

/** The state of a save made before the patch field existed (version 2, no `patch`). */
const PRE_CHANGE_SAVE = JSON.stringify({
  version: 2,
  started: true,
  world: boysRoom.id,
  screen: 'room',
  position: { x: 160, y: 130 },
  facing: 'down',
  doorUnlocked: true,
  dialogueLine: '',
  looted: ['chest:key'],
  inventory: [{ id: 'key', name: 'Brass key', description: 'Opens something.', icon: 'key' }],
  purse: 0,
  journal: ['Woke up in my room.', 'Found a brass key in the chest.'],
});

const seedsIn = (s: GameState) => s.inventory.filter((i) => i.id === 'seed');

/** Takes the seed out of the Backpack, as the boy does by searching it in his room. */
const takeSeedFromBackpack = (s: GameState) => void search(boysRoom, s, 'backpack');

describe('gameState seed and patch', () => {
  it('a new game holds no seed; the Backpack gives it', () => {
    const fresh = createDefaultState();
    expect(fresh.inventory).toEqual([]);
    expect(seedsIn(fresh)).toHaveLength(0);
  });

  it('the seed from the Backpack has a short description', () => {
    const state = createDefaultState();
    takeSeedFromBackpack(state);
    const seeds = seedsIn(state);
    expect(seeds).toHaveLength(1);
    expect(seeds[0].description.trim().length).toBeGreaterThan(0);
    expect(seeds[0].description.length).toBeLessThanOrEqual(100);
  });

  it('a new game has an empty, unplanted patch', () => {
    expect(createDefaultState().patch).toBe('empty');
  });

  it('a game loaded with nothing saved holds no seed and an empty patch', () => {
    const loaded = loadState(makeStorage());
    expect(seedsIn(loaded)).toHaveLength(0);
    expect(loaded.patch).toBe('empty');
  });

  it('START OVER gives no seed and an empty patch, also after the seed was used', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      takeSeedFromBackpack(s);
      useItem(s, 'seed', 'soil-patch');
    });
    store.reset();
    expect(seedsIn(store.state)).toHaveLength(0);
    expect(store.state.patch).toBe('empty');
    const reloaded = createStateStore(storage).state;
    expect(seedsIn(reloaded)).toHaveLength(0);
    expect(reloaded.patch).toBe('empty');
  });
});

describe('gameState saves the effect of a used item', () => {
  it('a planted patch and its journal entry survive save and load', () => {
    const storage = makeStorage();
    const state = createDefaultState();
    takeSeedFromBackpack(state);
    useItem(state, 'seed', 'soil-patch');
    saveState(state, storage);
    const loaded = loadState(storage);
    expect(loaded.patch).toBe('planted');
    expect(seedsIn(loaded)).toHaveLength(0);
    expect(loaded.journal).toEqual(state.journal);
    expect(loaded.journal.length).toBeGreaterThan(0);
  });

  it('the planted patch survives a reload through the store', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      takeSeedFromBackpack(s);
      useItem(s, 'seed', 'soil-patch');
    });
    const reloaded = createStateStore(storage).state;
    expect(reloaded.patch).toBe('planted');
    expect(seedsIn(reloaded)).toHaveLength(0);
    expect(reloaded.journal).toEqual(store.state.journal);
  });

  it('using the seed elsewhere saves nothing changed, so the reload keeps the seed', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      takeSeedFromBackpack(s);
      useItem(s, 'seed', 'door');
    });
    const reloaded = createStateStore(storage).state;
    expect(seedsIn(reloaded)).toHaveLength(1);
    expect(reloaded.patch).toBe('empty');
  });
});

describe('gameState old saves before the patch field', () => {
  const key = { id: 'key', name: 'Brass key', description: 'Opens something.', icon: 'key' };

  it('loads with its inventory unchanged and no seed added', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, PRE_CHANGE_SAVE);
    const loaded = loadState(storage);
    expect(loaded.started).toBe(true);
    expect(loaded.inventory).toEqual([key]);
    expect(seedsIn(loaded)).toHaveLength(0);
  });

  it('loads with an empty patch', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, PRE_CHANGE_SAVE);
    expect(loadState(storage).patch).toBe('empty');
  });

  it('an old save with an empty inventory loads with no seed granted', () => {
    const storage = makeStorage();
    const data = JSON.parse(PRE_CHANGE_SAVE);
    data.inventory = [];
    storage.setItem(STORAGE_KEY, JSON.stringify(data));
    const loaded = loadState(storage);
    expect(loaded.inventory).toEqual([]);
    expect(loaded.patch).toBe('empty');
  });

  it('keeps its inventory and empty patch after a change and a reload', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, PRE_CHANGE_SAVE);
    const store = createStateStore(storage);
    store.update((s) => {
      s.screen = 'garden';
    });
    const reloaded = createStateStore(storage).state;
    expect(reloaded.inventory).toEqual([key]);
    expect(reloaded.patch).toBe('empty');
  });
});

describe('gameState backpack opened flag', () => {
  const pre = () => JSON.parse(PRE_CHANGE_SAVE) as Record<string, unknown>;

  it('a new game has the backpack not yet opened', () => {
    expect(createDefaultState().backpackOpened).toBe(false);
  });

  it('saves the flag and restores it after a reload', () => {
    const storage = makeStorage();
    const state = createDefaultState();
    state.backpackOpened = true;
    saveState(state, storage);
    expect(JSON.parse(storage.data.get(STORAGE_KEY)!).backpackOpened).toBe(true);
    expect(loadState(storage).backpackOpened).toBe(true);
  });

  it('a save without the field still loads, with the backpack not opened and the rest kept', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, PRE_CHANGE_SAVE);
    const loaded = loadState(storage);
    expect(loaded.started).toBe(true);
    expect(loaded.backpackOpened).toBe(false);
    expect(loaded.inventory.map((i) => i.id)).toEqual(['key']);
  });

  it('a save with a flag that is not true or false loads as a fresh game', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify({ ...pre(), backpackOpened: 'yes' }));
    const loaded = loadState(storage);
    expect(loaded.started).toBe(false);
    expect(loaded.backpackOpened).toBe(false);
  });

  it('stays opened after a change and a reload through the store', () => {
    const storage = makeStorage();
    createStateStore(storage).update((s) => {
      s.backpackOpened = true;
    });
    expect(createStateStore(storage).state.backpackOpened).toBe(true);
  });

  it('START OVER resets the flag, in memory and after a reload', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      s.backpackOpened = true;
    });
    store.reset();
    expect(store.state.backpackOpened).toBe(false);
    expect(createStateStore(storage).state.backpackOpened).toBe(false);
  });
});

describe('gameState backpack marker condition', () => {
  it('shows once the seed is held, the patch is empty and the backpack is not opened', () => {
    const state = createDefaultState();
    takeSeedFromBackpack(state);
    expect(backpackMarkerShown(state)).toBe(true);
  });

  it('is hidden once the backpack has been opened', () => {
    const state = createDefaultState();
    state.backpackOpened = true;
    expect(backpackMarkerShown(state)).toBe(false);
  });

  it('is hidden once the seed is planted, with the backpack still unopened', () => {
    const state = createDefaultState();
    takeSeedFromBackpack(state);
    useItem(state, 'seed', 'soil-patch');
    expect(state.backpackOpened).toBe(false);
    expect(backpackMarkerShown(state)).toBe(false);
  });

  it('is hidden when no seed is held', () => {
    const state = createDefaultState();
    state.inventory = [];
    expect(backpackMarkerShown(state)).toBe(false);
  });

  it('shows for an old save that holds the seed on an empty patch', () => {
    const storage = makeStorage();
    const data: Record<string, unknown> = {
      ...(JSON.parse(PRE_CHANGE_SAVE) as Record<string, unknown>),
      patch: 'empty',
    };
    data.inventory = [createItem('seed')];
    storage.setItem(STORAGE_KEY, JSON.stringify(data));
    expect(backpackMarkerShown(loadState(storage))).toBe(true);
  });

  it('stays hidden across a reload once the seed is planted', () => {
    const storage = makeStorage();
    createStateStore(storage).update((s) => {
      takeSeedFromBackpack(s);
      useItem(s, 'seed', 'soil-patch');
    });
    expect(backpackMarkerShown(createStateStore(storage).state)).toBe(false);
  });
});

// Contract (planting the seed in the pot):
//  - The pot is the place id POT_PLACE ('flower-pot'), alongside the garden patch SOIL_PATCH.
//  - Using the seed at POT_PLACE consumes it and sets state.pot to 'planted'. The garden patch
//    (state.patch) stays 'empty'. Using it at SOIL_PATCH does the same for state.patch only.
//  - The saved game holds `pot`. A save without `pot` loads with state.pot 'empty' and its
//    garden patch and inventory unchanged. START OVER gives the seed back and empties both places.

const POT_PLACE = 'flower-pot';
const SOIL_PATCH_PLACE = 'soil-patch';

describe('gameState planting the seed in the pot', () => {
  it('a new game has an empty pot', () => {
    expect(createDefaultState().pot).toBe('empty');
  });

  it('a game loaded with nothing saved has an empty pot', () => {
    expect(loadState(makeStorage()).pot).toBe('empty');
  });

  it('planting in the pot uses the seed and marks only the pot', () => {
    const state = createDefaultState();
    takeSeedFromBackpack(state);
    expect(useItem(state, 'seed', POT_PLACE).used).toBe(true);
    expect(seedsIn(state)).toHaveLength(0);
    expect(state.pot).toBe('planted');
    expect(state.patch).toBe('empty');
  });

  it('a planted pot and the used seed survive save and load', () => {
    const storage = makeStorage();
    const state = createDefaultState();
    takeSeedFromBackpack(state);
    useItem(state, 'seed', POT_PLACE);
    saveState(state, storage);
    const loaded = loadState(storage);
    expect(loaded.pot).toBe('planted');
    expect(loaded.patch).toBe('empty');
    expect(seedsIn(loaded)).toHaveLength(0);
  });

  it('a planted pot survives a reload through the store', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      takeSeedFromBackpack(s);
      useItem(s, 'seed', POT_PLACE);
    });
    const reloaded = createStateStore(storage).state;
    expect(reloaded.pot).toBe('planted');
    expect(reloaded.patch).toBe('empty');
    expect(seedsIn(reloaded)).toHaveLength(0);
  });

  it('planting in the garden patch leaves the pot empty, also after a reload', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      takeSeedFromBackpack(s);
      useItem(s, 'seed', SOIL_PATCH_PLACE);
    });
    expect(store.state.pot).toBe('empty');
    expect(store.state.patch).toBe('planted');
    const reloaded = createStateStore(storage).state;
    expect(reloaded.pot).toBe('empty');
    expect(reloaded.patch).toBe('planted');
    expect(seedsIn(reloaded)).toHaveLength(0);
  });

  it.each([
    ['pot first, then garden', POT_PLACE, SOIL_PATCH_PLACE],
    ['garden first, then pot', SOIL_PATCH_PLACE, POT_PLACE],
  ])('with one seed, a second planting is refused (%s)', (_label, first, second) => {
    const state = createDefaultState();
    takeSeedFromBackpack(state);
    useItem(state, 'seed', first);
    const before = structuredClone(state);
    const result = useItem(state, 'seed', second);
    expect(result.used).toBe(false);
    expect(state).toEqual(before);
  });

  it.each([POT_PLACE, SOIL_PATCH_PLACE])('START OVER after planting at %s gives no seed and empties both places', (place) => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      takeSeedFromBackpack(s);
      useItem(s, 'seed', place);
    });
    store.reset();
    expect(seedsIn(store.state)).toHaveLength(0);
    expect(store.state.pot).toBe('empty');
    expect(store.state.patch).toBe('empty');
    const reloaded = createStateStore(storage).state;
    expect(seedsIn(reloaded)).toHaveLength(0);
    expect(reloaded.pot).toBe('empty');
    expect(reloaded.patch).toBe('empty');
  });

  it('after START OVER the seed can be planted in the pot again', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      takeSeedFromBackpack(s);
      useItem(s, 'seed', POT_PLACE);
    });
    store.reset();
    store.update((s) => {
      takeSeedFromBackpack(s);
      useItem(s, 'seed', POT_PLACE);
    });
    const reloaded = createStateStore(storage).state;
    expect(reloaded.pot).toBe('planted');
    expect(seedsIn(reloaded)).toHaveLength(0);
  });
});

describe('gameState old saves before the pot field', () => {
  const key = { id: 'key', name: 'Brass key', description: 'Opens something.', icon: 'key' };

  /** A copy of an existing save that has a garden sprout and no `pot` field. */
  const garden = (): string => {
    const data = JSON.parse(PRE_CHANGE_SAVE) as Record<string, unknown>;
    data.patch = 'planted';
    data.journal = ['Woke up in my room.', 'Planted a seed in the soil patch.'];
    delete data.pot;
    return JSON.stringify(data);
  };

  it('loads with the pot empty', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, garden());
    expect(loadState(storage).pot).toBe('empty');
  });

  it('loads with the garden sprout unchanged', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, garden());
    const loaded = loadState(storage);
    expect(loaded.patch).toBe('planted');
    expect(loaded.inventory).toEqual([key]);
    expect(loaded.journal).toEqual(['Woke up in my room.', 'Planted a seed in the soil patch.']);
    expect(seedsIn(loaded)).toHaveLength(0);
  });

  it('keeps the garden sprout and an empty pot after a change and a reload', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, garden());
    createStateStore(storage).update((s) => {
      s.screen = 'garden';
    });
    const reloaded = createStateStore(storage).state;
    expect(reloaded.patch).toBe('planted');
    expect(reloaded.pot).toBe('empty');
    expect(reloaded.inventory).toEqual([key]);
  });

  it('an old save with an empty garden loads with both places empty', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, PRE_CHANGE_SAVE);
    const loaded = loadState(storage);
    expect(loaded.patch).toBe('empty');
    expect(loaded.pot).toBe('empty');
  });
});

describe('gameState village entry record', () => {
  it('saves the home garden as the entry and loads it back', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      s.started = true;
      s.villageFrom = 'home-garden';
    });
    expect(loadState(storage).villageFrom).toBe('home-garden');
  });

  it('saves the winter garden as the entry and loads it back', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      s.started = true;
      s.world = winterRoom.id;
      s.screen = 'village';
      s.villageFrom = 'winter-garden';
    });
    expect(loadState(storage).villageFrom).toBe('winter-garden');
  });

  it('the recorded entry survives a reload through the store', () => {
    const storage = makeStorage();
    createStateStore(storage).update((s) => {
      s.started = true;
      s.villageFrom = 'home-garden';
    });
    const reloaded = createStateStore(storage).state;
    expect(reloaded.villageFrom).toBe('home-garden');
  });

  it('an old save without the entry loads with the winter garden as the entry', () => {
    const storage = makeStorage();
    saveState(createDefaultState(), storage);
    const data = JSON.parse(storage.getItem(STORAGE_KEY)!);
    delete data.villageFrom;
    data.started = true;
    data.world = winterRoom.id;
    data.screen = 'village';
    storage.setItem(STORAGE_KEY, JSON.stringify(data));
    expect(loadState(storage).villageFrom).toBe('winter-garden');
  });
});

/** A save made from a started fresh game, with `edit` applied to its saved JSON, then loaded. */
function loadEdited(edit: (data: Record<string, unknown>) => void): GameState {
  const storage = makeStorage();
  const started = createDefaultState();
  started.started = true;
  saveState(started, storage);
  const data = JSON.parse(storage.getItem(STORAGE_KEY)!) as Record<string, unknown>;
  edit(data);
  storage.setItem(STORAGE_KEY, JSON.stringify(data));
  return loadState(storage);
}

describe('gameState backpack gives the seed once', () => {
  it('searching and looting a new game gives one seed, and a reload keeps one', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    search(boysRoom, store, 'backpack');
    loot(boysRoom, store, 'backpack');
    search(boysRoom, store, 'backpack');
    loot(boysRoom, store, 'backpack');
    expect(seedsIn(store.state)).toHaveLength(1);
    expect(seedsIn(createStateStore(storage).state)).toHaveLength(1);
  });

  it('a save that already holds the seed counts the backpack as emptied', () => {
    const loaded = loadEdited((d) => {
      d.inventory = [createItem('seed')];
    });
    expect(seedsIn(loaded)).toHaveLength(1);
    expect(loot(boysRoom, loaded, 'backpack').items).toEqual([]);
    search(boysRoom, loaded, 'backpack');
    expect(seedsIn(loaded)).toHaveLength(1);
  });

  it('a save whose seed was planted in the soil patch counts the backpack as emptied', () => {
    const loaded = loadEdited((d) => {
      d.inventory = [];
      d.patch = 'planted';
    });
    expect(loot(boysRoom, loaded, 'backpack').items).toEqual([]);
    search(boysRoom, loaded, 'backpack');
    expect(seedsIn(loaded)).toHaveLength(0);
  });

  it('a save whose seed was planted in the flower pot counts the backpack as emptied', () => {
    const loaded = loadEdited((d) => {
      d.inventory = [];
      d.pot = 'planted';
    });
    expect(loot(boysRoom, loaded, 'backpack').items).toEqual([]);
    search(boysRoom, loaded, 'backpack');
    expect(seedsIn(loaded)).toHaveLength(0);
  });

  it('a save with no seed and nothing planted still gives the seed from the backpack, once', () => {
    const loaded = loadEdited((d) => {
      d.inventory = [];
    });
    search(boysRoom, loaded, 'backpack');
    loot(boysRoom, loaded, 'backpack');
    expect(seedsIn(loaded)).toHaveLength(1);
  });
});
