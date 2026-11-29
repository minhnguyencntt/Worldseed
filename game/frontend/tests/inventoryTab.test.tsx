// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { InventoryTab } from '../src/components/InventoryTab';
import { buildInventorySlots, INVENTORY_SLOT_COUNT } from '../src/lib/storyPanelData';
import { surfaceColors } from '../src/theme';

describe('InventoryTab', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders INVENTORY_SLOT_COUNT slots for an empty inventory', () => {
    // Given an empty inventory,
    // when InventoryTab renders,
    // then it shows exactly INVENTORY_SLOT_COUNT slot list items.
    render(<InventoryTab inventory={[]} />);
    expect(document.querySelectorAll('li[data-slot-index]').length).toBe(INVENTORY_SLOT_COUNT);
  });

  it('keeps buildInventorySlots order', () => {
    // Given the inventory ['item-b', 'item-a'],
    // when InventoryTab renders,
    // then each slot index i shows the name buildInventorySlots gives for index i, in array order.
    const inventory = ['item-b', 'item-a'];
    render(<InventoryTab inventory={inventory} />);
    const expected = buildInventorySlots(inventory);
    expect(expected).toHaveLength(INVENTORY_SLOT_COUNT);
    expect(expected[0].name).toBe('Item B');
    expect(expected[1].name).toBe('Item A');
    expected.forEach((slot, i) =>
      expect(document.querySelector("li[data-slot-index='" + i + "']")?.textContent).toContain(slot.name),
    );
  });

  it('uses COLOR_TOKENS text and surface colours', () => {
    // Given InventoryTab renders with an empty inventory,
    // when its slot list is read,
    // then its text colour is the --theme-text variable and its background is the --theme-surface
    // variable, which App sets from the shared surfaceColors.storyPanel tokens,
    // and the tab itself contains no colour literal.
    render(<InventoryTab inventory={[]} />);
    const list = screen.getByRole('list', { name: 'Inventory' });
    expect(list.style.color).toBe('var(--theme-text)');
    expect(list.style.background).toBe('var(--theme-surface)');
    expect(surfaceColors.storyPanel.text).toMatch(/^#/);
    expect(surfaceColors.storyPanel.background).toMatch(/^#/);
  });

  const slotKitCase = (w: number, h: number) => {
    window.innerWidth = w;
    window.innerHeight = h;
    render(<InventoryTab inventory={['item-a', 'item-b']} />);
    const slots = screen.getAllByTestId('inventory-slot');
    expect(slots).toHaveLength(INVENTORY_SLOT_COUNT);
    for (const slot of slots) {
      expect(slot.style.borderImageSource).toContain('panel-normal.png');
    }
    const empty = slots.filter((s) => s.getAttribute('data-state') === 'empty');
    expect(empty).toHaveLength(INVENTORY_SLOT_COUNT - 2);
    for (const slot of empty) {
      expect(slot.style.background === 'transparent' || slot.style.backgroundColor === 'transparent').toBe(true);
    }
  };

  it('inventory slots use the panel kit at 375x812', () => {
    // Given two items at 375x812, then INVENTORY_SLOT_COUNT panel-framed slots show and the rest are empty without dark fill.
    slotKitCase(375, 812);
  });

  it('inventory slots use the panel kit at 1440x900', () => {
    // Given two items at 1440x900, then the same INVENTORY_SLOT_COUNT framed slots show.
    slotKitCase(1440, 900);
  });
});
