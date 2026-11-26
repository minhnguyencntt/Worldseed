// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StoryPanel } from '../src/components/StoryPanel';
import { storyPanelPlacement } from '../src/layout/storyPanelPlacement';
import { useGameStore } from '../src/store/gameStore';

// Same viewport setup the layout tests use: StoryPanel reads window.innerWidth/innerHeight on mount.
function setViewport(width: number, height: number) {
  window.innerWidth = width;
  window.innerHeight = height;
}

function renderPanelAt375x812() {
  setViewport(375, 812);
  useGameStore.getState().hydrate();
  render(<StoryPanel />);
  // The panel root is the element that carries the sheet height.
  const root = document.querySelector('.story-content') as HTMLElement;
  return root;
}

describe('StoryPanel bottom sheet toggle at 375x812 (REQ-SG2-4)', () => {
  const expected = storyPanelPlacement(375, 812);
  if (expected.kind !== 'bottom-sheet') throw new Error('375x812 must be bottom-sheet');

  beforeEach(() => {
    setViewport(375, 812);
  });

  afterEach(() => {
    cleanup();
  });

  it('sheet toggle switches aria-expanded and height', () => {
    // Given StoryPanel is rendered in bottom-sheet mode at 375 x 812 with the store hydrated,
    // when the header toggle is pressed to collapse and then expand again,
    // then aria-expanded and the sheet height move from expanded (at most 365px) to collapsed (56px) and back.
    const root = renderPanelAt375x812();

    // The panel starts expanded, as the component's initial state and the collapse test both define.
    const toggle = screen.getByRole('button', { name: /collapse/i });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(root.style.height).toBe(`${expected.expandedHeight}px`);
    expect(expected.expandedHeight).toBeLessThanOrEqual(365);

    // Collapsed: the header toggle reports false and the sheet is 56px.
    fireEvent.click(toggle);
    const collapsedToggle = screen.getByRole('button', { name: /expand/i });
    expect(collapsedToggle.getAttribute('aria-expanded')).toBe('false');
    expect(root.style.height).toBe('56px');

    // Expanded again: aria-expanded is true and the height returns to the expanded height.
    fireEvent.click(collapsedToggle);
    const reopened = screen.getByRole('button', { name: /collapse/i });
    expect(reopened.getAttribute('aria-expanded')).toBe('true');
    expect(root.style.height).toBe(`${expected.expandedHeight}px`);
  });
});
