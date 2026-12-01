// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createInventoryPane } from './InventoryPane';
import { createDefaultState, type GameState } from '../room/gameState';
import type { LootItem } from '../room/types';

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
