// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InventoryTab } from '../src/components/InventoryTab';
import { IntroScreen } from '../src/components/IntroScreen';
import { StoryPanel } from '../src/components/StoryPanel';
import { INVENTORY_SLOT_COUNT, humaniseId } from '../src/lib/storyPanelData';
import { useGameStore } from '../src/store/gameStore';

// Seeds the shared game store (inventory ids) with the bundled opening node ('intro').
function seed(inventory: string[] = []) {
  useGameStore.getState().hydrate();
  useGameStore.getState().setState((prev) => ({ ...prev, inventory }));
}

describe('intro copy and choices', () => {
  afterEach(() => {
    cleanup();
  });

  it('IntroScreen shows the "You decide." line', () => {
    render(<IntroScreen onBegin={vi.fn()} />);

    expect(screen.getByText('You decide.')).toBeInTheDocument();
  });

  it('IntroScreen calls onBegin when the BEGIN button is clicked', () => {
    const onBegin = vi.fn();
    render(<IntroScreen onBegin={onBegin} />);

    fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));

    expect(onBegin).toHaveBeenCalledTimes(1);
  });

  it('StoryPanel moves the store to the look-around node when the first choice is clicked', () => {
    seed();
    render(<StoryPanel />);

    fireEvent.click(screen.getByRole('button', { name: 'Look around the room' }));

    expect(useGameStore.getState().state?.activeDialogue).toBe('look-around');
  });

  // The inventory slots are rendered by InventoryTab (the Inventory tab of the story slot), not by StoryPanel.
  it('StoryPanel renders six empty inventory slots when the inventory is empty', () => {
    seed([]);
    render(<InventoryTab inventory={[]} />);

    const slots = within(screen.getByRole('list', { name: 'Inventory' })).getAllByRole('listitem');
    expect(slots).toHaveLength(INVENTORY_SLOT_COUNT);
    for (const slot of slots) {
      expect(slot).toHaveAttribute('data-empty', 'true');
      expect(slot.textContent).toBe('');
    }
  });

  it('StoryPanel lists the humanised item name in the first slot when the inventory holds "old-key"', () => {
    seed(['old-key']);
    render(<InventoryTab inventory={['old-key']} />);

    const slots = within(screen.getByRole('list', { name: 'Inventory' })).getAllByRole('listitem');
    expect(slots).toHaveLength(INVENTORY_SLOT_COUNT);
    expect(slots[0]).toHaveTextContent(humaniseId('old-key'));
    expect(slots[0]).toHaveTextContent('Old Key');
    expect(slots[0]).toHaveTextContent('Inspect');
    expect(slots[0]).not.toHaveTextContent('old-key');
  });
});
