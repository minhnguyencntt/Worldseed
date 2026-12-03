// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { STORAGE_KEY, createStateStore, loadState } from './gameState';
import { inspect, loot, search } from './interactions';
import { createScreenManager, type ScreenHandle } from '../ui/ScreenManager';
import { createDialogue } from '../ui/Dialogue';
import type { Room } from './types';

// Contract for this ticket: every change goes through the store (createStateStore) and is saved.
//  - inspect/search/loot(room, store, objectId) take the store and change it with store.update.
//  - createScreenManager({ host, store, spawns, screens }) switches screens with store.update.
//  - createDialogue(initial, store) saves each new line (initial and setText) as dialogueLine.
//  - the start of the story is store.update(s => { s.started = true }).
// Each test reads the persisted value back with loadState(), not only the in-memory state.

const letter = { id: 'letter', name: 'Letter', description: 'A sealed letter.', icon: 'letter' };
const room: Room = {
  id: 'r',
  name: 'R',
  width: 320,
  height: 180,
  blocked: [],
  objects: [
    {
      id: 'bookshelf',
      name: 'Bookshelf',
      position: { x: 10, y: 10 },
      inspect: 'Dusty books.',
      search: 'A letter is tucked inside.',
      loot: [letter],
    },
  ],
};

beforeEach(() => localStorage.clear());

describe('save on every state change', () => {
  it('starting the story is saved', () => {
    const store = createStateStore();
    store.update((s) => {
      s.started = true;
    });
    expect(loadState().started).toBe(true);
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();
  });

  it('switching screen is saved', () => {
    const store = createStateStore();
    const host = document.createElement('div');
    const make = (): ScreenHandle => ({ root: document.createElement('main'), destroy() {} });
    const manager = createScreenManager({
      host,
      store,
      spawns: { room: { x: 40, y: 50 }, garden: { x: 165, y: 65 } },
      screens: { room: make, garden: make },
    } as never);
    manager.restore();
    manager.show('garden');
    expect(store.state.screen).toBe('garden');
    const saved = loadState();
    expect(saved.screen).toBe('garden');
    expect(saved.position).toEqual({ x: 165, y: 65 });
  });

  it('inspecting and searching add journal entries that are saved', () => {
    const store = createStateStore();
    inspect(room, store, 'bookshelf');
    expect(loadState().journal).toEqual(['Inspected Bookshelf']);
    search(room, store, 'bookshelf');
    expect(loadState().journal).toEqual(['Inspected Bookshelf', 'Searched Bookshelf']);
  });

  it('looting saves looted, inventory and the journal entry', () => {
    const store = createStateStore();
    search(room, store, 'bookshelf');
    loot(room, store, 'bookshelf');
    const saved = loadState();
    expect(saved.looted.has('bookshelf')).toBe(true);
    expect(saved.inventory.map((i) => i.id)).toEqual(['seed', 'letter']);
    expect(saved.journal).toContain('Looted Bookshelf: Letter');
  });

  it('a new dialogue line is saved', () => {
    const store = createStateStore();
    const dialogue = createDialogue('HELLO', store as never);
    expect(loadState().dialogueLine).toBe('HELLO');
    dialogue.setText('A NEW LINE');
    expect(store.state.dialogueLine).toBe('A NEW LINE');
    expect(loadState().dialogueLine).toBe('A NEW LINE');
    dialogue.destroy();
  });
});
