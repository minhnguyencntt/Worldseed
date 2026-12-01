// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createActionBar } from './ActionBar';
import { createRoomLayout } from './RoomLayout';
import { boysRoom } from '../room/rooms/boysRoom';
import { createDefaultState, type GameState } from '../room/gameState';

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
    expect(document.body.querySelectorAll('button').length).toBe(3);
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
    expect(state.inventory.map((i) => i.id)).toEqual(['travel-cloak']);
    expect(said.at(-1)).toMatch(/travel cloak/i);

    const before = said.length;
    btn(document.body, 'loot')!.click();
    expect(state.inventory.map((i) => i.id)).toEqual(['travel-cloak']);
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
    const onStart = vi.fn();
    const layout = createRoomLayout({
      title: 'Journey Log',
      subtitle: 'Day 0 • The Departure',
      dialogue: 'HELLO',
      button: 'Start journey',
      onStart,
    });
    document.body.replaceChildren(layout.root);
    layout.say('Behind the clothes hangs a sturdy travel cloak.');
    const text = layout.root.querySelector('[data-region="dialogue"] [data-dialogue-text]')!;
    expect(text.getAttribute('aria-label')).toBe('Behind the clothes hangs a sturdy travel cloak.');
    expect((text.textContent ?? '').length).toBeGreaterThan(0);
  });

  it('keeps one start button and no object controls until an object is tapped', () => {
    const layout = createRoomLayout({
      title: 'Journey Log',
      subtitle: 'Day 0 • The Departure',
      dialogue: 'HELLO',
      button: 'Start journey',
      onStart: () => {},
    });
    document.body.replaceChildren(layout.root);
    expect(layout.root.querySelectorAll('button').length).toBe(1);
  });
});
