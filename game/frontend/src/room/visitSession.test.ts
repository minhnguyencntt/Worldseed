// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY, createDefaultState, createStateStore, type GameState } from './gameState';
import { createVisitGame } from './visitSession';
import { loot, search, water, WATERING_FIRST_LINE } from './interactions';
import { SOIL_PATCH_PLACE, useItem } from './items';
import { boysRoom } from './rooms/boysRoom';

// Contract (a visit game is a separate in-memory session):
//  - createVisitGame() takes no arguments and returns a StateStore (the same store type the
//    normal game uses) backed by its own in-memory storage.
//  - The visit game begins as a fresh started game in the room: createDefaultState() with
//    started = true and screen = 'room'. It does not copy or load the saved game.
//  - Looting, watering, a quest reward and a move change only the visit store.
//  - No visit code reads or writes browser storage (localStorage or sessionStorage).

/** Every key and value in browser storage, in a stable order, so a change of any byte shows. */
function snapshotBrowserStorage(): Array<[string, string | null]> {
  const keys = Object.keys(localStorage).sort();
  return keys.map((key) => [key, localStorage.getItem(key)]);
}

/** A saved game with real progress: looted, planted, watered, paid and moved. */
function seedSavedGame(): GameState {
  const store = createStateStore(localStorage);
  store.update((s) => {
    s.started = true;
    s.screen = 'garden';
    s.position = { x: 70, y: 95 };
    s.facing = 'right';
    s.doorUnlocked = true;
    s.dialogueLine = 'The sprout looks happy.';
    s.journal.push('Woke up in my room.', 'Searched Bookshelf');
    s.looted.add('window');
    s.lookedUnder.add('window');
    s.opened.add('window');
    s.patch = 'planted';
    s.watered = true;
    s.backpackOpened = true;
    s.askedAboutRoad = true;
    s.mapMarkFollowed = true;
    s.weatherTurn = 3;
    s.purse = 12;
    s.questsPaid.add('water-seed');
  });
  return store.state;
}

/** Spies on every browser storage read and write, including sessionStorage. */
function spyOnBrowserStorage() {
  return {
    getItem: vi.spyOn(Storage.prototype, 'getItem'),
    setItem: vi.spyOn(Storage.prototype, 'setItem'),
    removeItem: vi.spyOn(Storage.prototype, 'removeItem'),
    clear: vi.spyOn(Storage.prototype, 'clear'),
  };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('a visit game', () => {
  it('begins as a fresh started game in the room, not a copy of the saved game', () => {
    const saved = seedSavedGame();
    // Quest rewards paid on update add to the seeded coins, so only check that there are some.
    expect(saved.purse).toBeGreaterThan(0);

    const visit = createVisitGame();

    expect(visit.state.started).toBe(true);
    expect(visit.state.screen).toBe('room');
    expect(visit.state.world).toBe(boysRoom.id);
    expect(visit.state).toEqual({ ...createDefaultState(), started: true, screen: 'room' });
  });

  it('changes by looting, watering, a quest reward and a move reach the visit state, and leave browser storage byte-for-byte unchanged', () => {
    seedSavedGame();
    const before = snapshotBrowserStorage();
    expect(before.length).toBeGreaterThan(0);
    const spies = spyOnBrowserStorage();

    const visit = createVisitGame();

    // The boy takes the seed from the Backpack first; a fresh visit game has none yet.
    search(boysRoom, visit, 'backpack');
    // Loot: search the bookshelf, then take its loot.
    search(boysRoom, visit, 'bookshelf');
    const looted = loot(boysRoom, visit, 'bookshelf');
    expect(looted.items.map((i) => i.id)).toEqual(['letter', 'old-book']);
    expect(visit.state.looted.has('bookshelf')).toBe(true);
    expect(visit.state.inventory.map((i) => i.id)).toEqual(['seed', 'letter', 'old-book']);

    // Watering: plant the seed in the soil patch, then water it.
    visit.update((s) => {
      useItem(s, 'seed', SOIL_PATCH_PLACE);
    });
    expect(visit.state.patch).toBe('planted');
    const purseBeforeWater = visit.state.purse;
    const watering = water(visit);
    expect(watering.text).toBe(WATERING_FIRST_LINE);
    expect(visit.state.watered).toBe(true);

    // Quest reward: the water-seed step pays its coins once, into the visit purse.
    expect(visit.state.questsPaid.has('water-seed')).toBe(true);
    expect(visit.state.purse).toBe(purseBeforeWater + 2);

    // Move: the boy walks to a new spot and faces another way.
    visit.update((s) => {
      s.position = { x: 200, y: 120 };
      s.facing = 'left';
    });
    expect(visit.state.position).toEqual({ x: 200, y: 120 });
    expect(visit.state.facing).toBe('left');

    // Check the spies before taking the snapshot: reading the snapshot goes through getItem too.
    expect(spies.getItem).not.toHaveBeenCalled();
    expect(spies.setItem).not.toHaveBeenCalled();
    expect(spies.removeItem).not.toHaveBeenCalled();
    expect(spies.clear).not.toHaveBeenCalled();
    expect(snapshotBrowserStorage()).toEqual(before);
  });

  it('never reads or writes the saved game key during creation or any change', () => {
    seedSavedGame();
    const savedValue = localStorage.getItem(STORAGE_KEY);
    expect(savedValue).not.toBeNull();
    const spies = spyOnBrowserStorage();

    const visit = createVisitGame();
    search(boysRoom, visit, 'bookshelf');
    loot(boysRoom, visit, 'bookshelf');
    visit.update((s) => {
      useItem(s, 'seed', SOIL_PATCH_PLACE);
    });
    water(visit);
    visit.update((s) => {
      s.position = { x: 200, y: 120 };
    });

    for (const spy of [spies.getItem, spies.setItem, spies.removeItem]) {
      for (const call of spy.mock.calls) {
        expect(call[0]).not.toBe(STORAGE_KEY);
      }
    }
    expect(spies.getItem).not.toHaveBeenCalled();
    expect(spies.setItem).not.toHaveBeenCalled();
    expect(spies.removeItem).not.toHaveBeenCalled();
    expect(localStorage.getItem(STORAGE_KEY)).toBe(savedValue);
  });
});
