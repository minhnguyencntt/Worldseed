// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StoryPanel } from '../src/components/StoryPanel';
import { scene } from '../src/runtime/content';
import { useGameStore } from '../src/store/gameStore';

// Distinct history lines so each one can be found by its own text.
const HISTORY_LINES = ['The lamp flickered twice.', 'Mum called from the kitchen.'];
const INVENTORY_ITEM = 'old-key';

// The 'intro' node is the bundled dialogue node with two choices (see bedroom.yaml).
const introNode = scene.dialogue.find((node) => node.id === 'intro');

describe('StoryPanel shows only narration and choices', () => {
  beforeEach(() => {
    // Given the store holds inventory items, two history entries and the 'intro' dialogue node active.
    useGameStore.getState().hydrate();
    useGameStore.getState().setState((prev) => ({
      ...prev,
      inventory: [INVENTORY_ITEM],
      history: [...HISTORY_LINES],
      activeDialogue: 'intro',
    }));
  });

  afterEach(() => {
    cleanup();
  });

  it('renders the inventory region', () => {
    // Given the store holds an inventory item,
    // when StoryPanel renders,
    // then the Inventory region exists once and contains the item's list entries.
    render(<StoryPanel />);

    const inventory = screen.getByRole('region', { name: 'Inventory' });
    expect(inventory).toBeInTheDocument();
    expect(within(inventory).getAllByRole('listitem').length).toBeGreaterThan(0);
    expect(within(inventory).getByText(/old[- ]key/i)).toBeInTheDocument();
  });

  it('renders no event log region', () => {
    // Given the store holds two history entries,
    // when StoryPanel renders,
    // then neither an Event log region nor a Story history list is in the panel (history lives in the Journey log tab).
    render(<StoryPanel />);

    expect(screen.queryByRole('region', { name: 'Event log' })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Story history' })).toBeNull();
    for (const line of HISTORY_LINES) {
      expect(screen.queryByText(line)).toBeNull();
    }
  });

  it('keeps narration and choice buttons', () => {
    // Given the 'intro' node with its speaker, text and two choices is active,
    // when StoryPanel renders,
    // then the speaker and body text are shown and the choice group holds exactly two buttons.
    expect(introNode).toBeDefined();
    render(<StoryPanel />);

    expect(screen.getByRole('heading', { level: 2, name: introNode!.speaker })).toBeInTheDocument();
    expect(screen.getByText(introNode!.text)).toBeInTheDocument();

    // The header Expand/Collapse toggle is also a button, so the count is scoped to the choice group.
    const choices = screen.getByRole('group', { name: 'Dialogue choices' });
    expect(within(choices).getAllByRole('button')).toHaveLength(2);
    expect(within(choices).getByRole('button', { name: 'Look around the room' })).toBeInTheDocument();
    expect(within(choices).getByRole('button', { name: "Let's explore" })).toBeInTheDocument();
  });
});
