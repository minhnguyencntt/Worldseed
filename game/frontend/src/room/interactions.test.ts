// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { beforeEach } from 'vitest';
import {
  createDefaultState,
  createStateStore,
  loadState,
  saveState,
  STORAGE_KEY,
  type GameState,
} from './gameState';
import { createItem } from './items';
import { boysRoom } from './rooms/boysRoom';
import { winterRoom } from './rooms/winterRoom';
import {
  arrivalLine,
  enterVillage,
  gardenGateTap,
  inspect,
  isEmpty,
  loot,
  returnFromVillage,
  search,
} from './interactions';
import type { Room } from './types';

// Contract: inspect/search/loot(room, state, objectId) mutate `state` in place
// (inventory, looted, journal) and return a result object.
//  - inspect/search return { text } with the object's text.
//  - loot returns { items, empty }: items just taken (LootItem[]), empty true when
//    the object has nothing (left) to give. Looting before searching takes nothing.
//  - isEmpty(room, state, objectId) reports whether the object has nothing left.

const letter = {
  id: 'letter',
  name: 'Letter',
  description: 'A sealed letter.',
  icon: 'letter',
};

const room: Room = {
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
      inspect: 'Dusty books line the shelves.',
      search: 'A letter is tucked between two books.',
      loot: [letter],
    },
    {
      id: 'rug',
      name: 'Rug',
      position: { x: 50, y: 50 },
      inspect: 'A worn rug.',
      search: 'Nothing under it.',
      loot: [],
    },
  ],
};

// A new game starts with an empty inventory; these cases start from an empty backpack.
const freshState = () => {
  const s = createDefaultState();
  s.inventory = [];
  return s;
};

describe('inspect', () => {
  it('returns the inspect text and adds one journal entry without touching inventory', () => {
    const state = freshState();
    const result = inspect(room, state, 'bookshelf');
    expect(result.text).toBe('Dusty books line the shelves.');
    expect(state.journal).toHaveLength(1);
    expect(state.journal[0]).toMatch(/inspect/i);
    expect(state.inventory).toEqual([]);
    expect(state.looted.size).toBe(0);
  });
});

describe('search then loot (acceptance)', () => {
  it('puts the letter in the inventory once with ordered journal entries; second loot is empty', () => {
    const state = freshState();

    const found = search(room, state, 'bookshelf');
    expect(found.text).toBe('A letter is tucked between two books.');

    const first = loot(room, state, 'bookshelf');
    expect(first.items.map((i) => i.id)).toEqual(['letter']);
    expect(state.inventory.map((i) => i.id)).toEqual(['letter']);
    expect(isEmpty(room, state, 'bookshelf')).toBe(true);

    expect(state.journal).toHaveLength(2);
    expect(state.journal[0]).toMatch(/search/i);
    expect(state.journal[1]).toMatch(/loot/i);

    const second = loot(room, state, 'bookshelf');
    expect(second.items).toEqual([]);
    expect(second.empty).toBe(true);
    expect(state.inventory.map((i) => i.id)).toEqual(['letter']);
    expect(isEmpty(room, state, 'bookshelf')).toBe(true);
  });
});

describe('loot before search', () => {
  it('takes nothing and leaves the object lootable afterwards', () => {
    const state = freshState();
    const result = loot(room, state, 'bookshelf');
    expect(result.items).toEqual([]);
    expect(state.inventory).toEqual([]);
    expect(state.looted.has('bookshelf')).toBe(false);
    expect(isEmpty(room, state, 'bookshelf')).toBe(false);

    search(room, state, 'bookshelf');
    loot(room, state, 'bookshelf');
    expect(state.inventory.map((i) => i.id)).toEqual(['letter']);
  });
});

describe('object with nothing to loot', () => {
  it('reports empty and adds nothing to the inventory', () => {
    const state = freshState();
    search(room, state, 'rug');
    expect(isEmpty(room, state, 'rug')).toBe(true);
    const result = loot(room, state, 'rug');
    expect(result.items).toEqual([]);
    expect(result.empty).toBe(true);
    expect(state.inventory).toEqual([]);
  });
});

describe('boys room wardrobe', () => {
  beforeEach(() => localStorage.clear());

  it('search names the travel cloak and the sword in one short sentence', () => {
    const state = freshState();
    const { text } = search(boysRoom, state, 'wardrobe');
    expect(text).toMatch(/travel cloak/i);
    expect(text).toMatch(/sword/i);
    expect(text.split(/[.!?]+\s*/).filter((x) => x.trim()).length).toBe(1);
    expect(text.length).toBeLessThanOrEqual(120);
  });

  it('loot gives the cloak and the sword once each, a second loot gives nothing', () => {
    const state = freshState();
    search(boysRoom, state, 'wardrobe');
    const first = loot(boysRoom, state, 'wardrobe');
    expect(first.items).toHaveLength(2);
    const names = state.inventory.map((i) => i.name.toLowerCase());
    expect(names.filter((n) => n.includes('travel cloak'))).toHaveLength(1);
    expect(names.filter((n) => n.includes('sword'))).toHaveLength(1);
    const sword = state.inventory.find((i) => /sword/i.test(i.name))!;
    expect(sword.description.trim().length).toBeGreaterThan(0);
    expect(sword.icon.trim().length).toBeGreaterThan(0);

    const second = loot(boysRoom, state, 'wardrobe');
    expect(second.items).toEqual([]);
    expect(second.empty).toBe(true);
    expect(state.inventory).toHaveLength(2);
  });

  it('both items persist after reload', () => {
    const store = createStateStore();
    search(boysRoom, store, 'wardrobe');
    loot(boysRoom, store, 'wardrobe');
    const saved = loadState();
    const names = saved.inventory.map((i) => i.name.toLowerCase());
    expect(names.some((n) => n.includes('travel cloak'))).toBe(true);
    expect(names.some((n) => n.includes('sword'))).toBe(true);
    expect(saved.looted.has('wardrobe')).toBe(true);
  });
});

describe('search after loot', () => {
  const GENERAL = 'There is nothing left here.';
  const withEmpty = (empty?: string): Room => ({
    ...room,
    objects: [{ ...room.objects[0], ...(empty ? { searchEmpty: empty } : {}) } as Room['objects'][number]],
  });

  it('describes the items when not yet looted', () => {
    const state = freshState();
    expect(search(withEmpty('Bare shelves.'), state, 'bookshelf').text).toBe(
      'A letter is tucked between two books.',
    );
  });

  it('says the general empty line after loot when the object has none', () => {
    const state = freshState();
    search(room, state, 'bookshelf');
    loot(room, state, 'bookshelf');
    const before = state.journal.length;
    expect(search(room, state, 'bookshelf').text).toBe(GENERAL);
    expect(state.journal).toHaveLength(before + 1);
    expect(state.journal[state.journal.length - 1]).toMatch(/search/i);
  });

  it('says its own empty line after loot when the object has one', () => {
    const r = withEmpty('Only dust remains on the shelf.');
    const state = freshState();
    state.looted.add('bookshelf');
    const before = state.journal.length;
    expect(search(r, state, 'bookshelf').text).toBe('Only dust remains on the shelf.');
    expect(state.journal).toHaveLength(before + 1);
    expect(state.journal[state.journal.length - 1]).toMatch(/search/i);
  });
});

describe('search on every boy\'s room object with loot', () => {
  const withLoot = boysRoom.objects.filter((o) => o.loot.length > 0);

  it.each(withLoot.map((o) => [o.id]))('%s: items before, empty line after', (id) => {
    const obj = boysRoom.objects.find((o) => o.id === id)!;
    const state = freshState();
    expect(search(boysRoom, state, id).text).toBe(obj.search);
    loot(boysRoom, state, id);
    expect(state.looted.has(id)).toBe(true);
    const before = state.journal.length;
    const after = search(boysRoom, state, id).text;
    const own = (obj as unknown as { searchEmpty?: string }).searchEmpty;
    expect(after).toBe(own ?? 'There is nothing left here.');
    expect(after).not.toBe(obj.search);
    expect(state.journal).toHaveLength(before + 1);
  });

  it('the wardrobe has its own empty line', () => {
    const w = boysRoom.objects.find((o) => o.id === 'wardrobe') as unknown as { searchEmpty?: string };
    expect(typeof w.searchEmpty).toBe('string');
    expect(w.searchEmpty!.trim()).not.toBe('');
    expect(w.searchEmpty).not.toBe('There is nothing left here.');
  });
});

describe('inspect after loot', () => {
  const GENERAL = 'There is nothing left here.';
  const withInspectEmpty = (empty?: string): Room => ({
    ...room,
    objects: [
      {
        ...room.objects[0],
        inspect: 'A shelf with a letter inside.',
        ...(empty ? { inspectEmpty: empty } : {}),
      } as Room['objects'][number],
    ],
  });

  it('describes the object normally before loot', () => {
    const state = freshState();
    expect(inspect(withInspectEmpty('Bare shelf.'), state, 'bookshelf').text).toBe('A shelf with a letter inside.');
  });

  it('uses its own empty line after loot when it has one', () => {
    const r = withInspectEmpty('Bare shelf.');
    const state = freshState();
    search(r, state, 'bookshelf');
    loot(r, state, 'bookshelf');
    expect(inspect(r, state, 'bookshelf').text).toBe('Bare shelf.');
  });

  it('falls back to the general empty line after loot', () => {
    const r = withInspectEmpty();
    const state = freshState();
    search(r, state, 'bookshelf');
    loot(r, state, 'bookshelf');
    expect(inspect(r, state, 'bookshelf').text).toBe(GENERAL);
  });

  it('still journals the inspect and leaves the inventory with each item once', () => {
    const state = freshState();
    search(room, state, 'bookshelf');
    loot(room, state, 'bookshelf');
    const before = state.journal.length;
    inspect(room, state, 'bookshelf');
    loot(room, state, 'bookshelf');
    expect(state.journal).toHaveLength(before + 1);
    expect(state.inventory.map((i) => i.id)).toEqual(['letter']);
  });

  it('boy\'s room: every looted object stops describing its loot as inside', () => {
    for (const o of boysRoom.objects.filter((x) => x.loot.length > 0)) {
      const state = freshState();
      search(boysRoom, state, o.id);
      loot(boysRoom, state, o.id);
      const text = inspect(boysRoom, state, o.id).text;
      expect(text).not.toBe(o.inspect);
      expect(text.trim()).not.toBe('');
      const inv = state.inventory.map((i) => i.id);
      expect(new Set(inv).size).toBe(inv.length);
    }
  });

  it('boy\'s room wardrobe: no clothes hanging inside after loot, second loot gives nothing', () => {
    const state = freshState();
    search(boysRoom, state, 'wardrobe');
    loot(boysRoom, state, 'wardrobe');
    expect(inspect(boysRoom, state, 'wardrobe').text).not.toMatch(/hanging inside/i);
    expect(loot(boysRoom, state, 'wardrobe').items).toEqual([]);
    expect(state.inventory).toHaveLength(2);
  });
});

describe('boys room table key', () => {
  it('search mentions the key; loot adds key plus the other table items; second search is empty', () => {
    const state = freshState();
    expect(search(boysRoom, state, 'table').text).toMatch(/key/i);

    const result = loot(boysRoom, state, 'table');
    expect(result.items.length).toBe(4);
    const ids = state.inventory.map((i) => i.id);
    expect(ids).toEqual(expect.arrayContaining(['game-shell', 'journal', 'quill']));

    const key = state.inventory.find((i) => /key/i.test(i.name))!;
    expect(key).toBeDefined();
    expect(key.name.toLowerCase()).toContain('key');
    expect(key.description.trim().length).toBeGreaterThan(0);
    expect(key.description).not.toMatch(/\n/);
    expect(key.icon).toBe('old-key');
    const others = state.inventory.filter((i) => i !== key).map((i) => i.icon);
    expect(others).not.toContain(key.icon);

    const again = search(boysRoom, state, 'table').text;
    expect(again).not.toMatch(/key/i);
    expect(isEmpty(boysRoom, state, 'table')).toBe(true);
    expect(loot(boysRoom, state, 'table').items).toEqual([]);
    expect(state.inventory).toHaveLength(4);
  });
});

// The line the boy says when a tap ends at an object: a line about that object. It is read, never run:
// it journals nothing, loots nothing and changes no saved state.
describe('arrivalLine: the line the boy says when he reaches a tapped object', () => {
  it('is a line about the object (its description), for every object of the boy room', async () => {
    const state = createDefaultState();
    for (const o of boysRoom.objects) {
      expect(arrivalLine(boysRoom, state, o.id)).toContain(o.inspect);
    }
  });

  it('gives the flower pot its own line, not the bed or table line', async () => {
    const state = createDefaultState();
    expect(arrivalLine(boysRoom, state, 'pot')).toContain('flower pot');
    expect(arrivalLine(boysRoom, state, 'pot')).not.toContain('patchwork bed');
    expect(arrivalLine(boysRoom, state, 'bed')).not.toContain('flower pot');
  });

  it('uses the empty description once the object has been looted', async () => {
    const state = createDefaultState();
    // loot only takes what was searched first
    search(boysRoom, state, 'wardrobe');
    loot(boysRoom, state, 'wardrobe');
    expect(arrivalLine(boysRoom, state, 'wardrobe')).toBe(
      boysRoom.objects.find((o) => o.id === 'wardrobe')!.inspectEmpty,
    );
  });

  it('changes no saved state: no journal entry, no loot, no searched or inspected mark', async () => {
    const state = createDefaultState();
    const before = JSON.stringify({
      journal: state.journal,
      looted: [...state.looted],
      inventory: state.inventory,
      purse: state.purse,
    });
    for (const o of boysRoom.objects) arrivalLine(boysRoom, state, o.id);
    const after = JSON.stringify({
      journal: state.journal,
      looted: [...state.looted],
      inventory: state.inventory,
      purse: state.purse,
    });
    expect(after).toBe(before);
    expect(state.journal).toEqual([]);
  });

  it('through a store, writes nothing to storage', async () => {
    const writes: string[] = [];
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
      setItem: (k: string, v: string) => {
        writes.push(k);
        data.set(k, String(v));
      },
      removeItem: (k: string) => void data.delete(k),
    };
    const store = createStateStore(storage);
    writes.length = 0;
    arrivalLine(boysRoom, store, 'table');
    expect(writes).toEqual([]);
    expect(store.state.journal).toEqual([]);
  });
});

describe('village gates: home garden gate, return gate and the entry record', () => {
  const makeStorage = () => {
    const data = new Map<string, string>();
    return {
      getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
      setItem: (k: string, v: string) => void data.set(k, String(v)),
      removeItem: (k: string) => void data.delete(k),
    };
  };

  const startedInHomeGarden = () => {
    const s = createDefaultState();
    s.started = true;
    s.screen = 'garden';
    s.world = boysRoom.id;
    return s;
  };

  it('the home garden gate takes the boy to the village with no "explore another day" line', () => {
    const state = startedInHomeGarden();
    const result = gardenGateTap(state);
    expect(result.text).not.toMatch(/another day/i);
    expect(state.screen).toBe('village');
    expect(state.villageFrom).toBe('home-garden');
  });

  it('from the home garden, the village return gate brings the boy back to the Home Garden', () => {
    const state = startedInHomeGarden();
    gardenGateTap(state);
    const world = returnFromVillage(state);
    expect(world).toBe(boysRoom.id);
    expect(state.world).toBe(boysRoom.id);
    expect(state.screen).toBe('garden');
  });

  it('from the winter garden, the village return gate brings the boy back to the winter garden', () => {
    const state = startedInHomeGarden();
    state.world = winterRoom.id;
    enterVillage(state, 'winter-garden');
    expect(state.villageFrom).toBe('winter-garden');
    const world = returnFromVillage(state);
    expect(world).toBe(winterRoom.id);
    expect(state.world).toBe(winterRoom.id);
    expect(state.screen).toBe('garden');
  });

  it('an old save without the entry record sends the boy to the winter garden from the return gate', () => {
    const storage = makeStorage();
    saveState(createDefaultState(), storage);
    const data = JSON.parse(storage.getItem(STORAGE_KEY)!);
    delete data.villageFrom;
    data.started = true;
    data.screen = 'village';
    data.world = winterRoom.id;
    storage.setItem(STORAGE_KEY, JSON.stringify(data));
    const store = createStateStore(storage);
    const world = returnFromVillage(store);
    expect(world).toBe(winterRoom.id);
    expect(store.state.world).toBe(winterRoom.id);
    expect(store.state.screen).toBe('garden');
  });

  it('through a store and a reload, the home garden entry still returns the boy to the Home Garden', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    store.update((s) => {
      s.started = true;
      s.screen = 'garden';
      s.world = boysRoom.id;
    });
    gardenGateTap(store);
    const reloaded = createStateStore(storage);
    expect(reloaded.state.screen).toBe('village');
    expect(returnFromVillage(reloaded)).toBe(boysRoom.id);
    expect(reloaded.state.screen).toBe('garden');
  });
});

describe('boys room backpack gives the seed once', () => {
  const GENERAL_EMPTY = 'There is nothing left here.';
  const backpack = boysRoom.objects.find((o) => o.id === 'backpack')!;
  const emptyLine = (): string =>
    (backpack as unknown as { searchEmpty?: string }).searchEmpty ?? GENERAL_EMPTY;
  const seedsHeld = (state: GameState) => state.inventory.filter((i) => i.id === 'seed');

  /** An in-memory storage, so a store can be reloaded from what it saved. */
  const memoryStorage = () => {
    const data = new Map<string, string>();
    return {
      getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
      setItem: (k: string, v: string) => void data.set(k, String(v)),
      removeItem: (k: string) => void data.delete(k),
    };
  };

  /** A started game saved to storage, with `edit` applied to its saved JSON, then loaded. */
  const loadEdited = (edit: (data: Record<string, unknown>) => void): GameState => {
    const storage = memoryStorage();
    const started = createDefaultState();
    started.started = true;
    saveState(started, storage);
    const data = JSON.parse(storage.getItem(STORAGE_KEY)!) as Record<string, unknown>;
    edit(data);
    storage.setItem(STORAGE_KEY, JSON.stringify(data));
    return loadState(storage);
  };

  it('a new game holds no seed before the backpack is searched or looted', () => {
    expect(seedsHeld(createDefaultState())).toHaveLength(0);
  });

  it('searching the backpack in a new game adds the seed once, and the line says it was found', () => {
    const state = createDefaultState();
    const { text } = search(boysRoom, state, 'backpack');
    expect(text).toMatch(/found/i);
    expect(text).not.toMatch(/empty/i);
    const seeds = seedsHeld(state);
    expect(seeds).toHaveLength(1);
    expect(seeds[0].name.trim().length).toBeGreaterThan(0);
    expect(seeds[0].description.trim().length).toBeGreaterThan(0);
    expect(seeds[0].icon.trim().length).toBeGreaterThan(0);
  });

  it('inspecting the backpack while the seed is still inside does not say it is empty', () => {
    const state = createDefaultState();
    const { text } = inspect(boysRoom, state, 'backpack');
    expect(text).not.toMatch(/empty/i);
  });

  it('looting after the search adds no second seed, and the backpack says it is empty', () => {
    const state = createDefaultState();
    search(boysRoom, state, 'backpack');
    const result = loot(boysRoom, state, 'backpack');
    expect(result.items).toEqual([]);
    expect(isEmpty(boysRoom, state, 'backpack')).toBe(true);
    expect(seedsHeld(state)).toHaveLength(1);
    const again = search(boysRoom, state, 'backpack').text;
    expect(again).toMatch(/empty/i);
    expect(again).toBe(emptyLine());
    expect(seedsHeld(state)).toHaveLength(1);
  });

  it('looting a new game straight away gives the seed once', () => {
    const state = createDefaultState();
    const result = loot(boysRoom, state, 'backpack');
    expect(result.items.map((i) => i.id)).toEqual(['seed']);
    expect(seedsHeld(state)).toHaveLength(1);
    const again = loot(boysRoom, state, 'backpack');
    expect(again.items).toEqual([]);
    expect(again.empty).toBe(true);
    expect(seedsHeld(state)).toHaveLength(1);
  });

  it('after a loot straight away, searching says the backpack is empty and adds no seed', () => {
    const state = createDefaultState();
    loot(boysRoom, state, 'backpack');
    expect(search(boysRoom, state, 'backpack').text).toBe(emptyLine());
    expect(seedsHeld(state)).toHaveLength(1);
  });

  it('any number of searches and loots gives one seed', () => {
    const state = createDefaultState();
    for (let n = 0; n < 3; n++) {
      search(boysRoom, state, 'backpack');
      loot(boysRoom, state, 'backpack');
    }
    expect(seedsHeld(state)).toHaveLength(1);
  });

  it('after a reload the seed is still held once and the backpack is still empty', () => {
    const storage = memoryStorage();
    const store = createStateStore(storage);
    search(boysRoom, store, 'backpack');
    const reloaded = createStateStore(storage);
    expect(seedsHeld(reloaded.state)).toHaveLength(1);
    expect(loot(boysRoom, reloaded, 'backpack').items).toEqual([]);
    expect(search(boysRoom, reloaded, 'backpack').text).toBe(emptyLine());
    expect(seedsHeld(reloaded.state)).toHaveLength(1);
  });

  it('an old save that already holds the seed counts the backpack as emptied', () => {
    const state = loadEdited((d) => {
      d.inventory = [createItem('seed')];
    });
    expect(loot(boysRoom, state, 'backpack').items).toEqual([]);
    expect(search(boysRoom, state, 'backpack').text).toBe(emptyLine());
    expect(seedsHeld(state)).toHaveLength(1);
  });

  it.each([
    ['the soil patch', 'patch'],
    ['the flower pot', 'pot'],
  ])('an old save whose seed was planted in %s counts the backpack as emptied', (_label, field) => {
    const state = loadEdited((d) => {
      d.inventory = [];
      d[field] = 'planted';
    });
    expect(loot(boysRoom, state, 'backpack').items).toEqual([]);
    expect(search(boysRoom, state, 'backpack').text).toBe(emptyLine());
    expect(seedsHeld(state)).toHaveLength(0);
  });

  it('an old save with no seed and nothing planted gives the seed from the backpack, once', () => {
    const state = loadEdited((d) => {
      d.inventory = [];
    });
    search(boysRoom, state, 'backpack');
    expect(loot(boysRoom, state, 'backpack').items).toEqual([]);
    expect(seedsHeld(state)).toHaveLength(1);
  });
});
