// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createInventoryPane } from './InventoryPane';
import { createDefaultState, type GameState } from '../room/gameState';

// Contract (inventory purse): the backpack shows the purse amount in [data-purse] whenever it is
// opened, so a coin find or a purchase is visible the next time the boy looks in his backpack.

let state: GameState;

beforeEach(() => {
  document.body.replaceChildren();
  state = createDefaultState();
});

describe('backpack purse', () => {
  it('shows the purse amount when opened', () => {
    state.purse = 7;
    const pane = createInventoryPane({ state });
    document.body.replaceChildren(pane.root);
    pane.open();
    expect(pane.root.querySelector('[data-purse]')!.textContent).toMatch(/\b7\b/);
  });

  it('shows the current amount after the purse changes', () => {
    state.purse = 7;
    const pane = createInventoryPane({ state });
    document.body.replaceChildren(pane.root);
    pane.open();
    pane.close();
    state.purse = 2;
    pane.open();
    const text = pane.root.querySelector('[data-purse]')!.textContent ?? '';
    expect(text).toMatch(/\b2\b/);
    expect(text).not.toMatch(/\b7\b/);
  });

  it('shows a zero purse as zero, not as missing', () => {
    const pane = createInventoryPane({ state });
    document.body.replaceChildren(pane.root);
    pane.open();
    expect(pane.root.querySelector('[data-purse]')!.textContent).toMatch(/\b0\b/);
  });
});
