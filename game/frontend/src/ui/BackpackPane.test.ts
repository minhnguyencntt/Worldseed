// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createInventoryPane } from './InventoryPane';
import { createDefaultState, type GameState } from '../room/gameState';
import { CARROT_ITEM } from '../room/items';

// Contract (Backpack pane, carrot): the carrot is listed with its name and its icon from
// src/art/items/carrot.png, and no USE button is shown for it, because the carrot is used at the
// snowman spot rather than from the Backpack.

let state: GameState;

const rows = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('[data-item]')];
const carrotRow = (root: HTMLElement) => rows(root).find((row) => row.getAttribute('data-item') === 'carrot');

beforeEach(() => {
  state = createDefaultState();
  state.inventory = [];
});

describe('Backpack pane: the carrot', () => {
  it('lists the carrot with its name and its icon when the Backpack opens', () => {
    state.inventory.push({ ...CARROT_ITEM });
    const pane = createInventoryPane({ state });
    document.body.replaceChildren(pane.root);
    pane.open();

    const row = carrotRow(pane.root);
    expect(row).toBeDefined();
    expect(row!.textContent).toContain('Carrot');
    const img = row!.querySelector<HTMLImageElement>('img');
    expect(img).not.toBeNull();
    expect(img!.getAttribute('src') ?? '').toMatch(/carrot\.png$/);
    pane.destroy();
  });

  it('shows no USE button for the carrot', () => {
    state.inventory.push({ ...CARROT_ITEM });
    const pane = createInventoryPane({ state, place: () => 'snowman-spot' });
    document.body.replaceChildren(pane.root);
    pane.open();

    const row = carrotRow(pane.root);
    expect(row).toBeDefined();
    expect(row!.querySelector('button[data-action="use"]')).toBeNull();
    expect(pane.root.querySelectorAll('button[data-action="use"]')).toHaveLength(0);
    pane.destroy();
  });
});
