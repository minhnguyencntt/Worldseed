// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createActionBar } from './ActionBar';
import { createRoomLayout } from './RoomLayout';
import { boysRoom } from '../room/rooms/boysRoom';
import {
  STORAGE_KEY,
  createDefaultState,
  createStateStore,
  loadState,
  type GameState,
  type StorageLike,
} from '../room/gameState';

const wardrobe = boysRoom.objects.find((o) => o.id === 'wardrobe')!;

let state: GameState;
let said: string[];

function setup() {
  const bar = createActionBar({ room: boysRoom, state, say: (t: string) => said.push(t) });
  document.body.replaceChildren();
  return bar;
}
const btn = (root: HTMLElement, a: string) =>
  root.querySelector(`button[data-action="${a}"]`) as HTMLButtonElement | null;

beforeEach(() => {
  state = createDefaultState();
  // A new game starts with a seed; these loot cases start from an empty backpack.
  state.inventory = [];
  said = [];
});

describe('createActionBar', () => {
  it('shows no Inspect, Search or Loot controls before an object is tapped', () => {
    const bar = setup();
    document.body.appendChild(bar.root);
    expect(btn(document.body, 'inspect')).toBeNull();
    expect(btn(document.body, 'search')).toBeNull();
    expect(btn(document.body, 'loot')).toBeNull();
  });

  it('shows labelled Inspect, Search and Loot buttons once an object is opened', () => {
    const bar = setup();
    document.body.appendChild(bar.root);
    bar.open('wardrobe');
    for (const a of ['inspect', 'search', 'loot']) {
      const b = btn(document.body, a);
      expect(b, a).not.toBeNull();
      expect((b!.textContent ?? '').trim().toUpperCase()).toBe(a.toUpperCase());
      expect(b!.querySelector('img')).toBeNull();
    }
    expect(document.body.querySelectorAll('button').length).toBe(4);
  });

  it('shows a fourth WHAT NEXT? button styled like the other three', () => {
    const bar = setup();
    document.body.appendChild(bar.root);
    bar.open('wardrobe');
    const buttons = [...bar.root.querySelectorAll('button')];
    expect(buttons.length).toBe(4);
    const last = buttons[3]!;
    expect((last.textContent ?? '').trim()).toBe('WHAT NEXT?');
    expect(last.type).toBe('button');
    expect(last.className).toBe(buttons[0]!.className);
  });

  it('calls onWhatNext with the opened object and changes no inspect, search or loot state', () => {
    const onWhatNext = vi.fn();
    const bar = createActionBar({
      room: boysRoom,
      state,
      say: (t: string) => said.push(t),
      onWhatNext,
    });
    document.body.replaceChildren(bar.root);
    bar.open('wardrobe');
    const before = JSON.stringify({
      inv: state.inventory,
      journal: state.journal,
      looted: [...state.looted],
    });
    const b = [...bar.root.querySelectorAll('button')].find(
      (x) => (x.textContent ?? '').trim() === 'WHAT NEXT?',
    )!;
    b.click();
    expect(onWhatNext).toHaveBeenCalledTimes(1);
    expect(onWhatNext).toHaveBeenCalledWith(wardrobe);
    expect(said).toEqual([]);
    expect(
      JSON.stringify({ inv: state.inventory, journal: state.journal, looted: [...state.looted] }),
    ).toBe(before);
  });

  it('hides the controls again on close', () => {
    const bar = setup();
    document.body.appendChild(bar.root);
    bar.open('wardrobe');
    bar.close();
    expect(btn(document.body, 'search')).toBeNull();
  });

  it('says the inspect text for the tapped object', () => {
    const bar = setup();
    document.body.appendChild(bar.root);
    bar.open('wardrobe');
    btn(document.body, 'inspect')!.click();
    expect(said.at(-1)).toBe(wardrobe.inspect);
  });

  it('wardrobe: search shows the search text, loot takes the cloak once, second loot says empty', () => {
    const bar = setup();
    document.body.appendChild(bar.root);
    bar.open('wardrobe');

    btn(document.body, 'search')!.click();
    expect(said.at(-1)).toBe(wardrobe.search);

    btn(document.body, 'loot')!.click();
    expect(state.inventory.map((i) => i.id)).toEqual(['travel-cloak', 'wooden-practice-sword']);
    expect(said.at(-1)).toMatch(/travel cloak/i);

    const before = said.length;
    btn(document.body, 'loot')!.click();
    expect(state.inventory.map((i) => i.id)).toEqual(['travel-cloak', 'wooden-practice-sword']);
    expect(said.length).toBe(before + 1);
    expect(said.at(-1)).toMatch(/wardrobe/i);
    expect(said.at(-1)).toMatch(/empty/i);
  });

  it('looting before searching takes nothing', () => {
    const bar = setup();
    document.body.appendChild(bar.root);
    bar.open('wardrobe');
    btn(document.body, 'loot')!.click();
    expect(state.inventory).toEqual([]);
  });

  it('does not call say after destroy', () => {
    const bar = setup();
    document.body.appendChild(bar.root);
    bar.open('wardrobe');
    const b = btn(document.body, 'inspect')!;
    bar.destroy();
    b.click();
    expect(said).toEqual([]);
  });
});

describe('RoomLayout dialogue and action bar', () => {
  it('say() replaces the dialogue panel text with the full answer', () => {
    const layout = createRoomLayout({
      title: 'Journey Log',
      subtitle: 'Day 0 • The Departure',
      dialogue: 'HELLO',
    });
    document.body.replaceChildren(layout.root);
    layout.say('Behind the clothes hangs a sturdy travel cloak.');
    const text = layout.root.querySelector('[data-region="dialogue"] [data-dialogue-text]')!;
    expect(text.getAttribute('aria-label')).toBe('Behind the clothes hangs a sturdy travel cloak.');
    expect((text.textContent ?? '').length).toBeGreaterThan(0);
  });

  it('keeps no start button and no object controls until an object is tapped', () => {
    const layout = createRoomLayout({
      title: 'Journey Log',
      subtitle: 'Day 0 • The Departure',
      dialogue: 'HELLO',
    });
    document.body.replaceChildren(layout.root);
    expect(layout.root.querySelectorAll('.start-button').length).toBe(0);
  });
});

describe('ActionBar with a state store', () => {
  const memory = () => {
    const data = new Map<string, string>();
    const storage: StorageLike = {
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
      removeItem: (k) => void data.delete(k),
    };
    return storage;
  };

  it('saves the search and the loot at once: looted, in the inventory and in the journal', () => {
    const storage = memory();
    const store = createStateStore(storage);
    const bar = createActionBar({ room: boysRoom, store, say: (t: string) => said.push(t) });
    document.body.replaceChildren(bar.root);
    bar.open('wardrobe');

    btn(document.body, 'search')!.click();
    expect(loadState(storage).journal).toContain('Searched Wardrobe'.replace('Wardrobe', wardrobe.name));

    btn(document.body, 'loot')!.click();
    const saved = loadState(storage);
    expect(saved.looted.has('wardrobe')).toBe(true);
    expect(saved.inventory.map((i) => i.id)).toEqual(['seed', 'travel-cloak', 'wooden-practice-sword']);
    expect(saved.journal.some((j) => j.startsWith(`Looted ${wardrobe.name}`))).toBe(true);
  });

  it('saves an inspect at once', () => {
    const storage = memory();
    const store = createStateStore(storage);
    const bar = createActionBar({ room: boysRoom, store, say: (t: string) => said.push(t) });
    document.body.replaceChildren(bar.root);
    bar.open('wardrobe');
    btn(document.body, 'inspect')!.click();
    expect(loadState(storage).journal).toContain(`Inspected ${wardrobe.name}`);
    expect(said.at(-1)).toBe(wardrobe.inspect);
  });

  it('does not loot before searching and saves nothing for it', () => {
    const storage = memory();
    const store = createStateStore(storage);
    const bar = createActionBar({ room: boysRoom, store, say: (t: string) => said.push(t) });
    document.body.replaceChildren(bar.root);
    bar.open('wardrobe');
    btn(document.body, 'loot')!.click();
    // Only the starting seed is held; the loot was not taken.
    expect(loadState(storage).inventory.map((i) => i.id)).toEqual(['seed']);
    expect(store.state.looted.has('wardrobe')).toBe(false);
  });
});

describe('createActionBar: OPEN is the window only', () => {
  const windowObject = boysRoom.objects.find((o) => o.id === 'window')!;

  it('the window shows OPEN beside Inspect, Search and Loot, before WHAT NEXT?', () => {
    const bar = setup();
    document.body.appendChild(bar.root);
    bar.open('window');
    const open = btn(document.body, 'open');
    expect(open).not.toBeNull();
    expect((open!.textContent ?? '').trim()).toBe('OPEN');
    const labels = [...bar.root.querySelectorAll('button')].map((b) => (b.textContent ?? '').trim());
    expect(labels).toEqual(['INSPECT', 'SEARCH', 'LOOT', 'OPEN', 'WHAT NEXT?']);
  });

  it.each(boysRoom.objects.filter((o) => o.id !== 'window').map((o) => o.id))(
    '%s shows no OPEN button',
    (id) => {
      const bar = setup();
      document.body.appendChild(bar.root);
      bar.open(id);
      expect(btn(document.body, 'open')).toBeNull();
    },
  );

  it('tapping OPEN calls onOpenWindow with the window and changes no inspect, search or loot state', () => {
    const onOpenWindow = vi.fn();
    const bar = createActionBar({
      room: boysRoom,
      state,
      say: (t: string) => said.push(t),
      onOpenWindow,
    });
    document.body.replaceChildren(bar.root);
    bar.open('window');
    const before = JSON.stringify({ inv: state.inventory, journal: state.journal, looted: [...state.looted] });
    btn(document.body, 'open')!.click();
    expect(onOpenWindow).toHaveBeenCalledTimes(1);
    expect(onOpenWindow).toHaveBeenCalledWith(windowObject);
    expect(said).toEqual([]);
    expect(JSON.stringify({ inv: state.inventory, journal: state.journal, looted: [...state.looted] })).toBe(before);
  });
});

describe('createActionBar: LOOK AT SCREEN is the Game Shell on the table', () => {
  const tableObject = boysRoom.objects.find((o) => o.id === 'table')!;
  const snapshot = (s: GameState) =>
    JSON.stringify(s, (_k, v) => (v instanceof Set ? [...v] : v));

  it('the table shows LOOK AT SCREEN after LOOT and before WHAT NEXT?', () => {
    const bar = setup();
    document.body.appendChild(bar.root);
    bar.open('table');
    const labels = [...bar.root.querySelectorAll('button')].map((b) => (b.textContent ?? '').trim());
    expect(labels).toEqual(['INSPECT', 'SEARCH', 'LOOT', 'LOOK AT SCREEN', 'WHAT NEXT?']);
    expect(btn(document.body, 'look-at-screen')).not.toBeNull();
  });

  it.each(boysRoom.objects.filter((o) => o.id !== 'table').map((o) => o.id))(
    '%s shows no LOOK AT SCREEN button',
    (id) => {
      const bar = setup();
      document.body.appendChild(bar.root);
      bar.open(id);
      expect(btn(document.body, 'look-at-screen')).toBeNull();
    },
  );

  it('tapping LOOK AT SCREEN calls onLookAtScreen with the table once and says nothing', () => {
    const onLookAtScreen = vi.fn();
    const bar = createActionBar({ room: boysRoom, state, say: (t: string) => said.push(t), onLookAtScreen });
    document.body.replaceChildren(bar.root);
    bar.open('table');
    btn(document.body, 'look-at-screen')!.click();
    expect(onLookAtScreen).toHaveBeenCalledTimes(1);
    expect(onLookAtScreen).toHaveBeenCalledWith(tableObject);
    expect(said).toEqual([]);
  });

  it('LOOK AT SCREEN changes no saved state: the stored game is the same before and after', () => {
    const data = new Map<string, string>();
    const storage: StorageLike = {
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
      removeItem: (k) => void data.delete(k),
    };
    const store = createStateStore(storage);
    const bar = createActionBar({ room: boysRoom, store, say: (t: string) => said.push(t), onLookAtScreen: () => {} });
    document.body.replaceChildren(bar.root);
    bar.open('table');
    const before = snapshot(store.state);
    const rawBefore = storage.getItem(STORAGE_KEY);

    btn(document.body, 'look-at-screen')!.click();

    expect(snapshot(store.state)).toBe(before);
    expect(storage.getItem(STORAGE_KEY)).toBe(rawBefore);
    expect(loadState(storage).journal).toEqual(store.state.journal);
  });

  it('INSPECT, SEARCH, LOOT and WHAT NEXT? still work beside LOOK AT SCREEN', () => {
    const onWhatNext = vi.fn();
    const bar = createActionBar({
      room: boysRoom,
      state,
      say: (t: string) => said.push(t),
      onLookAtScreen: () => {},
      onWhatNext,
    });
    document.body.replaceChildren(bar.root);
    bar.open('table');

    btn(document.body, 'inspect')!.click();
    expect(said.at(-1)).toBe(tableObject.inspect);

    btn(document.body, 'search')!.click();
    expect(said.at(-1)).toBe(tableObject.search);

    btn(document.body, 'loot')!.click();
    expect(state.inventory.map((i) => i.id)).toEqual(expect.arrayContaining(['game-shell', 'journal', 'quill']));

    const whatNext = [...bar.root.querySelectorAll('button')].find((b) => (b.textContent ?? '').trim() === 'WHAT NEXT?')!;
    whatNext.click();
    expect(onWhatNext).toHaveBeenCalledWith(tableObject);
  });
});

describe('RoomLayout: LOOK AT SCREEN reaches the room screen', () => {
  it('the table action bar of the room screen calls onLookAtScreen with the table', () => {
    const onLookAtScreen = vi.fn();
    const layoutState = createDefaultState();
    const layout = createRoomLayout({
      title: 'Journey Log',
      subtitle: 'Day 0 • The Departure',
      dialogue: 'HELLO',
      room: boysRoom,
      state: layoutState,
      onLookAtScreen,
    });
    document.body.replaceChildren(layout.root);
    layout.actions!.open('table');
    btn(document.body, 'look-at-screen')!.click();
    expect(onLookAtScreen).toHaveBeenCalledTimes(1);
    expect(onLookAtScreen).toHaveBeenCalledWith(boysRoom.objects.find((o) => o.id === 'table'));
  });
});
