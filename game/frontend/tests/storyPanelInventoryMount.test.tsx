// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INVENTORY_SLOT_COUNT } from '../src/lib/storyPanelData';

// Store and runtime modules are replaced with fixed fakes so StoryPanel renders from a known state.
const fixedState = {
  inventory: ['item-a', 'item-b'],
  history: [] as string[],
  activeDialogue: null,
};

vi.mock('../src/store/gameStore', () => ({
  useGameStore: (selector: (s: { state: typeof fixedState }) => unknown) => selector({ state: fixedState }),
}));

vi.mock('@game/systems/dialogue', () => ({
  getActiveNode: () => null,
}));

vi.mock('../src/runtime/chooseOption', () => ({
  chooseOption: vi.fn(),
}));

vi.mock('../src/runtime/content', () => ({
  scene: { title: 'The Boys Room', nodes: {}, start: '' },
}));

import { StoryPanel } from '../src/components/StoryPanel';

describe('StoryPanel inventory section', () => {
  afterEach(() => {
    cleanup();
  });

  it('mounts the inventory tab with INVENTORY_SLOT_COUNT slots', () => {
    // Given a store whose inventory holds two items,
    // when StoryPanel renders,
    // then the inventory section mounts InventoryTab and shows INVENTORY_SLOT_COUNT slot items.
    render(<StoryPanel />);
    expect(document.querySelectorAll('li[data-slot-index]').length).toBe(INVENTORY_SLOT_COUNT);
  });
});
