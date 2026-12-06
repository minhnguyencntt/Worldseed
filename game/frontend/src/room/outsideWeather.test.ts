import { describe, expect, it } from 'vitest';
import { createDefaultState, createStateStore, saveState, STORAGE_KEY } from './gameState';
import { lookOutside } from './interactions';
import { createItem } from './items';

// Contract (home garden weather, LOOK OUTSIDE):
//  - lookOutside(target, world) with world 'garden' (the home garden) or 'winter'. The target is a
//    StateStore (saved on every change) or a plain GameState (changed in place).
//  - It returns { weather, lines, hint }:
//      weather: 'rain' or 'sun' on a home garden look, null on a winter look.
//      lines:   the boy's lines for the look. A rainy home garden look includes the boy's rain line
//               (a line that mentions rain). A sunny look and a winter look never include it.
//      hint:    the seed planting hint when a seed is held and the soil patch is empty, else null.
//               It is returned on every home garden look, rainy or sunny.
//  - The saved state has `weatherTurn`, a count of home garden looks (0 in a new game). Garden
//    looks alternate: rain when the turn is even, sun when odd. Winter looks never advance it.
//  - A save without `weatherTurn` (an older save) loads with turn 0, so its next look is rainy.
//  - Reset (store.reset() or resetState) gives turn 0, so the next home garden look is rainy.

const PLANT_HINT = 'I could plant this seed at the soil patch.';

function makeStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
  };
}

/** A home garden look with a reload first: a fresh store is built from the saved game. */
function gardenLookAfterReload(storage: ReturnType<typeof makeStorage>) {
  return lookOutside(createStateStore(storage), 'garden');
}

const isRainLine = (line: string) => /rain/i.test(line);

describe('home garden weather: four looks with reloads', () => {
  it('a new game gives rain, sun, rain, sun across four looks with a reload between each', () => {
    const storage = makeStorage();
    const weathers = [0, 1, 2, 3].map(() => gardenLookAfterReload(storage).weather);
    expect(weathers).toEqual(['rain', 'sun', 'rain', 'sun']);
  });

  it('the same sequence holds when all four looks are made on one store', () => {
    const storage = makeStorage();
    const store = createStateStore(storage);
    const weathers = [0, 1, 2, 3].map(() => lookOutside(store, 'garden').weather);
    expect(weathers).toEqual(['rain', 'sun', 'rain', 'sun']);
  });
});

describe('home garden weather: older saves without the value', () => {
  /** A version 2 save from before the weather turn: the current save with `weatherTurn` removed. */
  function oldSaveStorage() {
    const storage = makeStorage();
    saveState(createDefaultState(), storage);
    const data = JSON.parse(storage.data.get(STORAGE_KEY)!);
    delete data.weatherTurn;
    storage.setItem(STORAGE_KEY, JSON.stringify(data));
    return storage;
  }

  it('an older save without the weather value loads and its next look is rainy', () => {
    const storage = oldSaveStorage();
    expect(gardenLookAfterReload(storage).weather).toBe('rain');
  });

  it('an older save then gives rain, sun, rain, sun across four looks with reloads', () => {
    const storage = oldSaveStorage();
    const weathers = [0, 1, 2, 3].map(() => gardenLookAfterReload(storage).weather);
    expect(weathers).toEqual(['rain', 'sun', 'rain', 'sun']);
  });
});

describe('home garden weather: the boy rain line', () => {
  it('only rainy looks include the rain line; sunny looks do not', () => {
    const storage = makeStorage();
    const looks = [0, 1, 2, 3].map(() => gardenLookAfterReload(storage));

    looks.forEach((look, i) => {
      if (i % 2 === 0) {
        expect(look.weather).toBe('rain');
        expect(look.lines.length).toBeGreaterThan(0);
        expect(look.lines.some(isRainLine)).toBe(true);
      } else {
        expect(look.weather).toBe('sun');
        expect(look.lines.some(isRainLine)).toBe(false);
      }
    });
  });
});

describe('home garden weather: seed planting hint', () => {
  it('a held seed with the soil patch empty still returns the hint on rainy and sunny looks', () => {
    const storage = makeStorage();
    // The boy holds the seed the Backpack gives, with the soil patch still empty.
    const held = createDefaultState();
    held.inventory.push(createItem('seed'));
    saveState(held, storage);
    const looks = [0, 1, 2, 3].map(() => gardenLookAfterReload(storage));
    expect(looks.map((l) => l.weather)).toEqual(['rain', 'sun', 'rain', 'sun']);
    for (const look of looks) expect(look.hint).toBe(PLANT_HINT);
  });

  it('no hint when no seed is held', () => {
    const store = createStateStore(makeStorage());
    store.update((s) => {
      s.inventory = [];
    });
    const look = lookOutside(store, 'garden');
    expect(look.weather).toBe('rain');
    expect(look.hint).toBeNull();
  });

  it('no hint once the seed is planted in the soil patch', () => {
    const store = createStateStore(makeStorage());
    store.update((s) => {
      s.patch = 'planted';
    });
    expect(lookOutside(store, 'garden').hint).toBeNull();
  });
});

describe('home garden weather: winter looks', () => {
  it('winter looks do not change the turn: rain, then winter looks, then sun', () => {
    const storage = makeStorage();
    expect(gardenLookAfterReload(storage).weather).toBe('rain');

    lookOutside(createStateStore(storage), 'winter');
    lookOutside(createStateStore(storage), 'winter');

    expect(gardenLookAfterReload(storage).weather).toBe('sun');
  });

  it('winter looks before the first home garden look leave the next one rainy', () => {
    const storage = makeStorage();
    lookOutside(createStateStore(storage), 'winter');
    expect(gardenLookAfterReload(storage).weather).toBe('rain');
  });

  it('a winter look never includes the rain line', () => {
    const storage = makeStorage();
    const winter = lookOutside(createStateStore(storage), 'winter');
    expect(winter.lines.some(isRainLine)).toBe(false);
  });
});

describe('home garden weather: reset', () => {
  it('after three looks (rain, sun, rain) a reset makes the next home garden look rainy', () => {
    const storage = makeStorage();
    expect(gardenLookAfterReload(storage).weather).toBe('rain');
    expect(gardenLookAfterReload(storage).weather).toBe('sun');
    expect(gardenLookAfterReload(storage).weather).toBe('rain');

    const store = createStateStore(storage);
    store.reset();
    expect(lookOutside(store, 'garden').weather).toBe('rain');
  });

  it('the look after a reset is saved, so the look after a reload from it is sunny', () => {
    const storage = makeStorage();
    gardenLookAfterReload(storage);
    const store = createStateStore(storage);
    store.reset();
    expect(lookOutside(store, 'garden').weather).toBe('rain');
    expect(gardenLookAfterReload(storage).weather).toBe('sun');
  });
});
