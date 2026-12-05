// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createActionBar } from './ActionBar';
import { createInventoryPane } from './InventoryPane';
import { boysRoom } from '../room/rooms/boysRoom';
import { createDefaultState, createStateStore, type GameState } from '../room/gameState';

// Contract (LOOK UNDER in the action bar and the Backpack):
//  - Only the bed's action bar shows a LOOK UNDER button (data-action="look-under").
//  - Choosing it says one short line and puts one map into the Backpack; choosing it again
//    says a short line and adds no second map.
//  - The Backpack lists the map with its icon, name and description.

const btn = (root: HTMLElement, a: string) =>
  root.querySelector<HTMLButtonElement>(`button[data-action="${a}"]`);

const isShortLine = (text: string) => {
  const t = text.trim();
  return t.length > 0 && t.length <= 120 && t.split(/[.!?]+\s*/).filter((x) => x.trim()).length === 1;
};

let state: GameState;
let said: string[];

beforeEach(() => {
  document.body.replaceChildren();
  state = createDefaultState();
  said = [];
});

function mountBar() {
  const data = new Map<string, string>();
  const storage = {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
  };
  const store = createStateStore(storage);
  const bar = createActionBar({ room: boysRoom, store, say: (t: string) => said.push(t) });
  document.body.replaceChildren(bar.root);
  return { bar, store };
}

describe('action bar: LOOK UNDER is the bed only', () => {
  it('the bed shows a LOOK UNDER button', () => {
    const { bar } = mountBar();
    bar.open('bed');
    const b = btn(document.body, 'look-under');
    expect(b).not.toBeNull();
    expect((b!.textContent ?? '').trim().toUpperCase()).toBe('LOOK UNDER');
  });

  it('the bed keeps INSPECT, SEARCH and LOOT next to LOOK UNDER and WHAT NEXT?', () => {
    const { bar } = mountBar();
    bar.open('bed');
    for (const a of ['inspect', 'search', 'loot']) expect(btn(document.body, a), a).not.toBeNull();
    const buttons = [...bar.root.querySelectorAll('button')];
    expect(buttons).toHaveLength(5);
    expect((buttons[4].textContent ?? '').trim()).toBe('WHAT NEXT?');
  });

  it.each(boysRoom.objects.filter((o) => o.id !== 'bed').map((o) => o.id))(
    '%s shows no LOOK UNDER button',
    (id) => {
      const { bar } = mountBar();
      bar.open(id);
      expect(btn(document.body, 'look-under')).toBeNull();
    },
  );
});

describe('action bar: choosing LOOK UNDER', () => {
  it('says a short line and puts one map into the Backpack', () => {
    const { bar, store } = mountBar();
    bar.open('bed');
    btn(document.body, 'look-under')!.click();
    expect(said).toHaveLength(1);
    expect(isShortLine(said[0])).toBe(true);
    expect(store.state.inventory.filter((i) => i.id === 'map')).toHaveLength(1);
  });

  it('choosing it again says a short line and leaves exactly one map', () => {
    const { bar, store } = mountBar();
    bar.open('bed');
    btn(document.body, 'look-under')!.click();
    btn(document.body, 'look-under')!.click();
    expect(said).toHaveLength(2);
    expect(isShortLine(said[1])).toBe(true);
    expect(store.state.inventory.filter((i) => i.id === 'map')).toHaveLength(1);
  });
});

describe('Backpack: the map with its icon', () => {
  it('lists the map with a picture, name and description', () => {
    const { bar, store } = mountBar();
    bar.open('bed');
    btn(document.body, 'look-under')!.click();

    const pane = createInventoryPane({ state: store.state });
    document.body.replaceChildren(pane.root);
    pane.open();
    const row = pane.root.querySelector<HTMLElement>('[data-item="map"]');
    expect(row).not.toBeNull();
    const img = row!.querySelector('img');
    expect(img).not.toBeNull();
    expect(img!.getAttribute('src') ?? '').toMatch(/\/map\.(png|webp)/);
    expect(row!.textContent).toContain('Map');
    expect((row!.querySelector('.inventory__desc')?.textContent ?? '').trim().length).toBeGreaterThan(0);
  });

  it('the map has an icon file in the item art folder', () => {
    const icons = import.meta.glob('../art/items/map.{png,webp}', { eager: true, query: '?url', import: 'default' });
    expect(Object.keys(icons)).toHaveLength(1);
  });
});
