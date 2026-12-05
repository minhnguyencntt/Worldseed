// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInventoryPane, type InventoryPane } from './InventoryPane';
import { createDefaultState, type GameState } from '../room/gameState';
import { ITEM_DEFINITIONS, MAP_ITEM } from '../room/items';

// Contract (the map opened from the Backpack):
//  - The Backpack lists the map as a row with data-item="map". The whole row is the tap target:
//    tapping it opens the map view ([data-map], see MapPane.test.ts). The map has no USE button.
//  - Opening the map keeps the Backpack open with its items. It does not write to the journal
//    and does not call the Backpack's onClose.
//  - CLOSE on the map (or Escape while the map is open) closes only the map. The Backpack is
//    showing again, still open, with the map still listed in it.
//  - Destroying the Backpack removes the map view from the page.

let state: GameState;
// Every pane made in a test is destroyed afterwards, so no Escape listener or map view leaks into the next test.
let panes: InventoryPane[] = [];

const mapView = () => document.querySelector<HTMLElement>('[data-map]');
const mapRow = (root: HTMLElement) => root.querySelector<HTMLElement>('[data-item="map"]');
const mapClose = () => mapView()?.querySelector<HTMLButtonElement>('button[data-action="close"]');

function mount(onClose?: () => void): InventoryPane {
  const pane = createInventoryPane({ state, onClose });
  panes.push(pane);
  document.body.replaceChildren(pane.root);
  return pane;
}

function pressEscape() {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
}

beforeEach(() => {
  document.body.replaceChildren();
  state = createDefaultState();
  state.inventory = [];
  state.journal = [];
  state.inventory.push({ ...MAP_ITEM });
});

afterEach(() => {
  for (const pane of panes) pane.destroy();
  panes = [];
  document.querySelectorAll('[data-map]').forEach((el) => el.remove());
});

describe('the map row in the Backpack', () => {
  it('is listed with the map picture, name and description', () => {
    const pane = mount();
    pane.open();
    const row = mapRow(pane.root);
    expect(row).not.toBeNull();
    expect(row!.querySelector('img')).not.toBeNull();
    expect(row!.textContent).toContain('Map');
    expect(row!.textContent).toContain(MAP_ITEM.description);
  });

  it('has no USE button, since the map is not used anywhere', () => {
    expect(ITEM_DEFINITIONS.map).toBeUndefined();
    const pane = mount();
    pane.open();
    expect(mapRow(pane.root)!.querySelector('button[data-action="use"]')).toBeNull();
  });

  it('is the tap target itself, not a button nested inside another target', () => {
    const pane = mount();
    pane.open();
    const row = mapRow(pane.root)!;
    const isControl = row.tagName === 'BUTTON' || row.getAttribute('role') === 'button';
    expect(isControl).toBe(true);
    expect(row.querySelectorAll('button')).toHaveLength(0);
  });
});

describe('tapping the map in the Backpack', () => {
  it('opens the map view over the Backpack', () => {
    const pane = mount();
    pane.open();
    mapRow(pane.root)!.click();
    expect(mapView()).not.toBeNull();
    expect(mapView()!.hidden).toBe(false);
  });

  it('keeps the Backpack open with its items while the map is open', () => {
    const onClose = vi.fn();
    const pane = mount(onClose);
    pane.open();
    mapRow(pane.root)!.click();
    expect(pane.isOpen()).toBe(true);
    expect(mapRow(pane.root)).not.toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('does not write a second Backpack entry to the journal', () => {
    const pane = mount();
    pane.open();
    expect(state.journal).toHaveLength(1);
    mapRow(pane.root)!.click();
    expect(state.journal).toHaveLength(1);
    mapClose()!.click();
    expect(state.journal).toHaveLength(1);
  });

  it('does not let the tap reach the room behind the Backpack', () => {
    const behind = vi.fn();
    document.body.addEventListener('click', behind);
    const pane = mount();
    pane.open();
    mapRow(pane.root)!.click();
    document.body.removeEventListener('click', behind);
    expect(behind).not.toHaveBeenCalled();
  });
});

describe('CLOSE on the map returns to the Backpack', () => {
  it('hides the map, shows the Backpack again with the map still in it', () => {
    const pane = mount();
    pane.open();
    mapRow(pane.root)!.click();
    mapClose()!.click();
    expect(mapView()!.hidden).toBe(true);
    expect(pane.isOpen()).toBe(true);
    expect(pane.root.hidden).toBe(false);
    expect(mapRow(pane.root)).not.toBeNull();
    expect(state.inventory.filter((i) => i.id === 'map')).toHaveLength(1);
  });

  it('does not close the Backpack or tell the room it closed', () => {
    const onClose = vi.fn();
    const pane = mount(onClose);
    pane.open();
    mapRow(pane.root)!.click();
    mapClose()!.click();
    expect(onClose).not.toHaveBeenCalled();
    expect(pane.isOpen()).toBe(true);
  });

  it('can open the map again after it is closed, without a second map view', () => {
    const pane = mount();
    pane.open();
    mapRow(pane.root)!.click();
    mapClose()!.click();
    mapRow(pane.root)!.click();
    expect(document.querySelectorAll('[data-map]')).toHaveLength(1);
    expect(mapView()!.hidden).toBe(false);
  });

  it('closes the Backpack with its own CLOSE as before', () => {
    const onClose = vi.fn();
    const pane = mount(onClose);
    pane.open();
    mapRow(pane.root)!.click();
    mapClose()!.click();
    pane.root.querySelector<HTMLButtonElement>('button[data-action="close"]')!.click();
    expect(pane.isOpen()).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('Escape while the map is open', () => {
  it('closes only the map and leaves the Backpack open', () => {
    const onClose = vi.fn();
    const pane = mount(onClose);
    pane.open();
    mapRow(pane.root)!.click();
    pressEscape();
    expect(mapView()!.hidden).toBe(true);
    expect(pane.isOpen()).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes the Backpack on a second Escape, with the map already closed', () => {
    const onClose = vi.fn();
    const pane = mount(onClose);
    pane.open();
    mapRow(pane.root)!.click();
    pressEscape();
    pressEscape();
    expect(pane.isOpen()).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('lifecycle', () => {
  it('destroying the Backpack removes the map view from the page', () => {
    const pane = mount();
    pane.open();
    mapRow(pane.root)!.click();
    expect(mapView()).not.toBeNull();
    pane.destroy();
    expect(mapView()).toBeNull();
  });
});
