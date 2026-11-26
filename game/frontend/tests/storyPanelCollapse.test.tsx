// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StoryPanel } from '../src/components/StoryPanel';
import { useGameStore } from '../src/store/gameStore';

// Seeds the shared game store the way the app does: hydrate a fresh state, then render.
function renderPanel() {
  useGameStore.getState().hydrate();
  render(<StoryPanel />);
}

describe('StoryPanel collapse toggle', () => {
  afterEach(() => {
    cleanup();
  });

  it('toggle aria-expanded flips between true and false', () => {
    // Given StoryPanel is rendered with the store hydrated,
    // when the header toggle is pressed,
    // then its aria-expanded flips from true to false and back to true on the next press.
    renderPanel();

    const toggle = screen.getByRole('button', { expanded: true });
    expect(toggle).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(screen.getByRole('button', { expanded: false })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(screen.getByRole('button', { expanded: true })).toBeInTheDocument();
  });
});
