// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createJourneyPane, type JourneyPane } from './JourneyPane';
import {
  STORAGE_KEY,
  createDefaultState,
  createStateStore,
  loadState,
  type GameState,
  type StorageLike,
} from '../room/gameState';
import { askAboutRoad, lookUnder, water, talkToRanger } from '../room/interactions';
import { CARROT_ITEM, MAP_ITEM } from '../room/items';
import { boysRoom } from '../room/rooms/boysRoom';

// Contract (the 'Find the green mark' step in the Journey log):
//  - Before the ranger handover the log shows no 'Find the green mark' row; the rows are the same as
//    before (three quests, then the build-a-snowman step).
//  - After the handover the row 'Find the green mark' is the one current row. It is never done and
//    shows no coin reward. The other unfinished rows show as upcoming.
//  - The state holds after a save and reload, and no other step completing makes it done.
//  - A save from before the handover shows no 'Find the green mark' row.

const GREEN_MARK = 'Find the green mark';

function makeStorage(): StorageLike & { data: Map<string, string> } {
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
}

const rows = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('[data-quest]')];
const rowText = (el: HTMLElement) => el.querySelector<HTMLElement>('.journey__quest-text')?.textContent?.trim() ?? '';
const rowStatus = (el: HTMLElement) =>
  el.querySelector<HTMLElement>('.journey__quest-status')?.textContent?.trim().toLowerCase() ?? '';
const greenMarkRow = (root: HTMLElement) => rows(root).find((el) => rowText(el) === GREEN_MARK);

function openLog(state: GameState): JourneyPane {
  const pane = createJourneyPane({ state });
  document.body.replaceChildren(pane.root);
  pane.open();
  return pane;
}

/** A new game holding the map (taken from under the bed) and the given carrots, saved to storage. */
function playerWithMapAndCarrots(storage: StorageLike, n: number) {
  const store = createStateStore(storage);
  store.update((s) => {
    s.lookedUnder.add('bed');
    s.inventory.push({ ...MAP_ITEM });
    for (let i = 0; i < n; i++) s.inventory.push({ ...CARROT_ITEM });
  });
  return store;
}

/** A version 2 save from before the handover: the map is held, no ranger record. */
const OLD_SAVE_BEFORE_HANDOVER = JSON.stringify({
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
  inventory: [{ id: 'map', name: 'Map', description: 'A folded map of the Known world, with a green mark far away.', icon: 'map' }],
  purse: 3,
  journal: ['Looked under Bed: Map'],
  patch: 'empty',
  pot: 'empty',
  backpackOpened: true,
  watered: false,
  askedAboutRoad: false,
});

beforeEach(() => {
  document.body.replaceChildren();
});

describe('Find the green mark in the journey log', () => {
  it('shows no Find the green mark row before the ranger handover', () => {
    const store = playerWithMapAndCarrots(makeStorage(), 0);
    const pane = openLog(store.state);
    expect(rows(pane.root)).toHaveLength(4);
    expect(greenMarkRow(pane.root)).toBeUndefined();
  });

  it('shows Find the green mark as the one current row after the handover', () => {
    const store = playerWithMapAndCarrots(makeStorage(), 3);
    talkToRanger(store);
    const pane = openLog(store.state);
    const row = greenMarkRow(pane.root);
    expect(row).toBeDefined();
    expect(rowStatus(row!)).toBe('current');
    const currents = rows(pane.root).filter((el) => rowStatus(el) === 'current');
    expect(currents).toEqual([row]);
  });

  it('shows Find the green mark as not done after the handover', () => {
    const store = playerWithMapAndCarrots(makeStorage(), 3);
    talkToRanger(store);
    const pane = openLog(store.state);
    expect(rowStatus(greenMarkRow(pane.root)!)).not.toBe('done');
  });

  it('shows no coin reward on the Find the green mark row', () => {
    const store = playerWithMapAndCarrots(makeStorage(), 3);
    talkToRanger(store);
    const pane = openLog(store.state);
    const row = greenMarkRow(pane.root)!;
    expect(row.querySelector('.journey__quest-reward')).toBeNull();
    expect(row.textContent ?? '').not.toMatch(/coins?\b/i);
  });

  it('keeps Find the green mark current and not done after save and reload', () => {
    const storage = makeStorage();
    const store = playerWithMapAndCarrots(storage, 3);
    talkToRanger(store);
    const reloaded = loadState(storage);
    const pane = openLog(reloaded);
    const row = greenMarkRow(pane.root);
    expect(row).toBeDefined();
    expect(rowStatus(row!)).toBe('current');
  });

  it('keeps Find the green mark not done even when every earlier step is done', () => {
    const store = playerWithMapAndCarrots(makeStorage(), 3);
    talkToRanger(store);
    store.update((s) => {
      s.patch = 'planted';
    });
    water(store);
    lookUnder(boysRoom, store, 'bed');
    askAboutRoad(store);
    store.update((s) => {
      s.snowmanBuilt = true;
    });
    const pane = openLog(store.state);
    expect(rowStatus(greenMarkRow(pane.root)!)).toBe('current');
  });

  it('gives an older save without the handover no Find the green mark row', () => {
    const storage = makeStorage();
    storage.setItem(STORAGE_KEY, OLD_SAVE_BEFORE_HANDOVER);
    const pane = openLog(loadState(storage));
    expect(rows(pane.root)).toHaveLength(4);
    expect(greenMarkRow(pane.root)).toBeUndefined();
  });

  it('a new game still shows quest 1 as the current row', () => {
    const pane = openLog(createDefaultState());
    expect(rows(pane.root).map(rowStatus)).toEqual(['current', 'upcoming', 'upcoming', 'upcoming']);
  });
});
