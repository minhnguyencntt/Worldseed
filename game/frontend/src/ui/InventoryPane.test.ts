// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInventoryPane } from './InventoryPane';
import { createDefaultState, type GameState } from '../room/gameState';
import type { LootItem } from '../room/types';
import { ITEM_DEFINITIONS, SOIL_PATCH_PLACE, createItem, useItem } from '../room/items';

const letter: LootItem = { id: 'letter', name: 'Letter', description: 'A sealed letter from far away.', icon: 'letter' };
const coins: LootItem = { id: 'coins', name: 'Coins', description: 'A handful of old coins.', icon: 'coins' };

let state: GameState;

function mount(onClose?: () => void) {
  const pane = createInventoryPane({ state, onClose });
  document.body.replaceChildren(pane.root);
  return pane;
}
const rows = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('[data-item]')];

beforeEach(() => {
  state = createDefaultState();
  // A new game starts with an empty backpack; the Backpack object gives the seed only when searched.
  state.inventory = [];
});

describe('createInventoryPane', () => {
  it('is closed and lists nothing until opened', () => {
    const pane = mount();
    expect(pane.isOpen()).toBe(false);
    expect(rows(pane.root)).toHaveLength(0);
  });

  it('lists the icon, name and description of a looted item', () => {
    state.inventory.push({ ...letter });
    const pane = mount();
    pane.open();
    expect(pane.isOpen()).toBe(true);
    const [row] = rows(pane.root);
    expect(row).toBeDefined();
    expect(row.querySelector('img')).not.toBeNull();
    expect(row.querySelector('img')!.getAttribute('src') ?? '').toMatch(/letter/);
    expect(row.textContent).toContain('Letter');
    expect(row.textContent).toContain('A sealed letter from far away.');
  });

  it('lists every item in loot order, with the full description (no truncation)', () => {
    const long = 'Long text '.repeat(60).trim();
    state.inventory.push({ ...letter }, { ...coins, description: long });
    const pane = mount();
    pane.open();
    const list = rows(pane.root);
    expect(list).toHaveLength(2);
    expect(list[0].textContent).toContain('Letter');
    expect(list[1].textContent).toContain('Coins');
    expect(list[1].textContent).toContain(long);
  });

  it('shows the seed with its own item picture, not a shop picture', () => {
    state.inventory.push(createItem('seed'));
    const pane = mount();
    pane.open();
    const src = pane.root.querySelector('img')!.getAttribute('src') ?? '';
    expect(src).toMatch(/seed\.png/);
    expect(src).not.toMatch(/art\/shop/);
  });

  it('uses live text, not text inside images', () => {
    state.inventory.push({ ...letter });
    const pane = mount();
    pane.open();
    const img = pane.root.querySelector('img')!;
    expect(img.getAttribute('src') ?? '').not.toMatch(/^data:/);
  });

  it('has a scroll container inside the pane that holds the items', () => {
    state.inventory.push({ ...letter });
    const pane = mount();
    pane.open();
    const scroll = pane.root.querySelector<HTMLElement>('[data-scroll]')!;
    expect(scroll).not.toBeNull();
    expect(scroll.contains(rows(pane.root)[0])).toBe(true);
  });

  it('is a modal dialog placed on the L40 layer', () => {
    const pane = mount();
    pane.open();
    expect(pane.root.getAttribute('aria-modal') === 'true' || pane.root.querySelector('[aria-modal="true"]')).toBeTruthy();
    expect(pane.root.style.zIndex).toBe('var(--z-L40)');
  });

  it('records the opening in the journal, once per opening', () => {
    const pane = mount();
    pane.open();
    expect(state.journal).toHaveLength(1);
    expect(state.journal[0]).toMatch(/opened/i);
    expect(state.journal[0]).toMatch(/backpack/i);
    pane.open();
    expect(state.journal).toHaveLength(1);
    pane.close();
    pane.open();
    expect(state.journal).toHaveLength(2);
  });

  it('does not write to the journal when it closes', () => {
    const pane = mount();
    pane.open();
    pane.close();
    expect(state.journal).toHaveLength(1);
  });

  it('closes with the close button and tells the room', () => {
    const onClose = vi.fn();
    const pane = mount(onClose);
    pane.open();
    const close = pane.root.querySelector<HTMLButtonElement>('button[data-action="close"]')!;
    expect(close).not.toBeNull();
    expect((close.textContent ?? '').trim().length + (close.getAttribute('aria-label') ?? '').length).toBeGreaterThan(0);
    close.click();
    expect(pane.isOpen()).toBe(false);
    expect(rows(pane.root)).toHaveLength(0);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape', () => {
    const onClose = vi.fn();
    const pane = mount(onClose);
    pane.open();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(pane.isOpen()).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows items looted since the last opening', () => {
    const pane = mount();
    pane.open();
    pane.close();
    state.inventory.push({ ...coins });
    pane.open();
    expect(rows(pane.root)).toHaveLength(1);
    expect(rows(pane.root)[0].textContent).toContain('Coins');
  });

  it('does not let pointer events reach the room behind it', () => {
    const behind = vi.fn();
    document.body.addEventListener('pointerdown', behind);
    const pane = mount();
    pane.open();
    pane.root.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    document.body.removeEventListener('pointerdown', behind);
    expect(behind).not.toHaveBeenCalled();
  });

  it('ignores open and Escape after destroy', () => {
    const onClose = vi.fn();
    const pane = mount(onClose);
    pane.destroy();
    pane.open();
    expect(state.journal).toEqual([]);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onClose).not.toHaveBeenCalled();
  });
});

// Contract for the USE action (what these tests rely on):
//  - InventoryPaneOptions gains place(): string (where the boy is now) and onUse(itemId): void.
//  - A row has a USE button (button[data-action="use"]) only when its item is defined in
//    ITEM_DEFINITIONS with at least one place where it fits. Other items have no USE action.
//  - USE at a place where the item fits: the pane closes and onUse(itemId) is called once.
//    The pane does not change the inventory itself; the caller uses the item.
//  - USE anywhere else: the pane stays open, the item stays, onUse is not called, and the boy's
//    line (the item's notHereLine) shows in the element [data-boy-line], which is not hidden.
//  - The USE button is at least 44x44 CSS px in room.css (.inventory__use).

type PaneOptions = { onClose?: () => void; onUse?: (itemId: string) => void; place?: () => string };

function mountWith(options: PaneOptions) {
  const pane = createInventoryPane({ state, ...options });
  document.body.replaceChildren(pane.root);
  return pane;
}
const useButtons = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLButtonElement>('button[data-action="use"]')];
const boyLine = (root: HTMLElement) => root.querySelector<HTMLElement>('[data-boy-line]');
const isShown = (el: HTMLElement) => !el.hidden && el.closest('[hidden]') === null;
const seedRows = (root: HTMLElement) =>
  rows(root).filter((row) => row.getAttribute('data-item') === 'seed');

describe('USE action in the inventory', () => {
  it('shows USE only for items that can be used', () => {
    state.inventory.push(createItem('seed'), { ...letter }, { ...coins });
    const pane = mountWith({ place: () => SOIL_PATCH_PLACE });
    pane.open();
    const [seed] = seedRows(pane.root);
    expect(seed.querySelector('button[data-action="use"]')).not.toBeNull();
    for (const row of rows(pane.root).filter((r) => r.getAttribute('data-item') !== 'seed')) {
      expect(row.querySelector('button[data-action="use"]')).toBeNull();
    }
  });

  it('labels USE with its text and the item name, so it reads on its own', () => {
    state.inventory.push(createItem('seed'));
    const pane = mountWith({ place: () => SOIL_PATCH_PLACE });
    pane.open();
    const use = useButtons(pane.root)[0];
    expect(use).toBeDefined();
    expect(use.textContent?.trim()).toBe('USE');
    expect(use.getAttribute('aria-label') ?? '').toMatch(/seed/i);
  });

  it('at the soil patch, closes the pane and hands the seed over once', () => {
    state.inventory.push(createItem('seed'));
    const onUse = vi.fn();
    const onClose = vi.fn();
    const pane = mountWith({ place: () => SOIL_PATCH_PLACE, onUse, onClose });
    pane.open();
    useButtons(pane.root)[0].click();
    expect(onUse).toHaveBeenCalledTimes(1);
    expect(onUse).toHaveBeenCalledWith('seed');
    expect(pane.isOpen()).toBe(false);
    expect(pane.root.hidden).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('at the soil patch, the seed is no longer listed once it is planted', () => {
    state.inventory.push(createItem('seed'));
    const pane = mountWith({
      place: () => SOIL_PATCH_PLACE,
      onUse: (id) => useItem(state, id, SOIL_PATCH_PLACE),
    });
    pane.open();
    useButtons(pane.root)[0].click();
    expect(state.inventory.some((i) => i.id === 'seed')).toBe(false);
    pane.open();
    expect(seedRows(pane.root)).toHaveLength(0);
  });

  it('elsewhere, keeps the seed and shows the boy\'s line inside the open pane', () => {
    state.inventory.push(createItem('seed'));
    const onUse = vi.fn();
    const pane = mountWith({ place: () => 'outside', onUse });
    pane.open();
    useButtons(pane.root)[0].click();
    expect(onUse).not.toHaveBeenCalled();
    expect(pane.isOpen()).toBe(true);
    expect(pane.root.hidden).toBe(false);
    expect(state.inventory.map((i) => i.id)).toEqual(['seed']);
    expect(seedRows(pane.root)).toHaveLength(1);
    const line = boyLine(pane.root);
    expect(line).not.toBeNull();
    expect(isShown(line!)).toBe(true);
    expect(line!.textContent).toContain(ITEM_DEFINITIONS.seed.notHereLine);
  });

  it('with several of an item, using one takes away exactly one', () => {
    state.inventory.push(createItem('seed'), createItem('seed'), createItem('seed'));
    const pane = mountWith({
      place: () => SOIL_PATCH_PLACE,
      onUse: (id) => useItem(state, id, SOIL_PATCH_PLACE),
    });
    pane.open();
    expect(seedRows(pane.root)).toHaveLength(3);
    useButtons(pane.root)[0].click();
    expect(state.inventory.filter((i) => i.id === 'seed')).toHaveLength(2);
    pane.open();
    expect(seedRows(pane.root)).toHaveLength(2);
  });

  it('gives USE a touch target of at least 44 by 44 CSS pixels', () => {
    const css = readFileSync(join(__dirname, 'room.css'), 'utf8');
    const rule = /\.inventory__use\s*\{([^}]*)\}/.exec(css);
    expect(rule).not.toBeNull();
    const minWidth = /min-width:\s*(\d+)px/.exec(rule![1]);
    const minHeight = /min-height:\s*(\d+)px/.exec(rule![1]);
    expect(Number(minWidth?.[1])).toBeGreaterThanOrEqual(44);
    expect(Number(minHeight?.[1])).toBeGreaterThanOrEqual(44);
  });
});
