// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { getActiveNode } from '@game/systems/dialogue';
import { StoryPanel } from '../src/components/StoryPanel';
import { scene } from '../src/runtime/content';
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

  it('collapsed StoryPanel renders only header and toggle', () => {
    // Given StoryPanel is rendered expanded with the store hydrated,
    // when the header toggle is pressed to collapse it,
    // then the choices, the narration text and the body region are gone,
    // the header title and the toggle remain, and the narration returns when expanded again.
    renderPanel();

    const narration = getActiveNode(useGameStore.getState().state!, scene)!.text;
    expect(screen.getByText(narration)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { expanded: true }));

    expect(screen.queryByRole('button', { name: /choice/i })).toBeNull();
    expect(screen.queryByText(narration)).toBeNull();
    expect(document.getElementById('story-panel-body')).toBeNull();

    const title = screen.getByRole('heading', { level: 1, name: scene.title });
    expect(title).toHaveClass('text-[14px]');
    expect(title).toHaveClass('whitespace-nowrap');
    expect(screen.getByRole('button', { expanded: false })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(screen.getByText(narration)).toBeInTheDocument();
  });
});
