// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// The store is replaced with a fixed fake so GameTabs reads a known inventory and history.
vi.mock('../src/store/gameStore', () => ({
  useGameStore: (selector: (s: { state: { inventory: string[]; history: string[] } }) => unknown) =>
    selector({ state: { inventory: ['item-a'], history: ['entry-a'] } }),
}));

// InventoryTab and EventLogTab are stubbed so no store or Phaser is involved.
vi.mock('../src/components/InventoryTab', () => ({
  InventoryTab: () => <div data-testid="inventory-stub" />,
}));

vi.mock('../src/components/EventLogTab', () => ({
  EventLogTab: () => <div data-testid="log-stub" />,
}));

import { GameTabs } from '../src/components/GameTabs';

describe('mounts only selected tab', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders only the Inventory content first', () => {
    // Given GameTabs is rendered for the first time,
    // when no tab has been clicked,
    // then only the Inventory content is mounted and the Inventory tab is selected.
    const { getByTestId, queryByTestId, getByRole } = render(<GameTabs />);
    expect(getByTestId('inventory-stub')).toBeInTheDocument();
    expect(queryByTestId('log-stub')).toBeNull();
    expect(getByRole('tab', { name: 'Inventory' })).toHaveAttribute('aria-selected', 'true');
  });

  it('switches to Log and unmounts Inventory', () => {
    // Given GameTabs is rendered with Inventory selected,
    // when the Log tab is clicked,
    // then the Log content is mounted and the Inventory content is unmounted.
    const { getByRole, getByTestId, queryByTestId } = render(<GameTabs />);
    fireEvent.click(getByRole('tab', { name: 'Log' }));
    expect(getByTestId('log-stub')).toBeInTheDocument();
    expect(queryByTestId('inventory-stub')).toBeNull();
  });

  it('switches back to Inventory', () => {
    // Given the Log tab has been selected,
    // when the Inventory tab is clicked,
    // then the Inventory content is mounted again and the Log content is unmounted.
    const { getByRole, getByTestId, queryByTestId } = render(<GameTabs />);
    fireEvent.click(getByRole('tab', { name: 'Log' }));
    fireEvent.click(getByRole('tab', { name: 'Inventory' }));
    expect(getByTestId('inventory-stub')).toBeInTheDocument();
    expect(queryByTestId('log-stub')).toBeNull();
  });
});
