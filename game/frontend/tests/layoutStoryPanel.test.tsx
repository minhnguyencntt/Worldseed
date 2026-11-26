// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameLayout } from '../src/components/GameLayout';

// The Phaser room needs a canvas, so the room host is replaced by a plain div.
vi.mock('../src/components/PhaserHost', () => ({ PhaserHost: () => <div data-testid='room' /> }));

function setViewport(width: number, height: number) {
  window.innerWidth = width;
  window.innerHeight = height;
}

function renderLayout(story: ReactNode) {
  return render(
    <GameLayout
      scene={<div data-testid='room' />}
      story={story}
    />,
  );
}

describe('GameLayout docked row (REQ-SG23-1)', () => {
  beforeEach(() => {
    setViewport(1024, 768);
  });

  afterEach(() => {
    cleanup();
  });

  it('docks the story panel beside the room at 1280px', () => {
    // Given a 1280 x 800 viewport (docked placement),
    // when GameLayout renders with a room and a story panel,
    // then the room slot sits in a flex-row container next to the story panel,
    // and the room slot fills the free height and width.
    setViewport(1280, 800);
    renderLayout(<section data-testid='story-panel'>story</section>);

    const slot = screen.getByTestId('room-slot');
    expect(slot.parentElement).toHaveClass('flex-row');
    expect(slot.nextElementSibling).not.toBeNull();
    expect(slot.nextElementSibling).toBe(screen.getByTestId('story-panel'));
    expect(slot).toHaveClass('flex-1', 'min-h-0');
  });

  it('keeps the room slot inside the same row as the story panel at 1280px', () => {
    // Given a 1280 x 800 viewport,
    // when GameLayout renders,
    // then the room slot and the story panel share one parent element.
    setViewport(1280, 800);
    renderLayout(<section data-testid='story-panel'>story</section>);

    const slot = screen.getByTestId('room-slot');
    expect(screen.getByTestId('story-panel').parentElement).toBe(slot.parentElement);
  });
});

describe('GameLayout bottom-sheet placement (REQ-SG23-2)', () => {
  afterEach(() => {
    cleanup();
  });

  it('stacks the story panel below the room at 375px', () => {
    // Given a 375 x 812 viewport (bottom-sheet placement),
    // when GameLayout renders with a room and a story panel,
    // then the room slot's container is a flex-col and the story panel follows the room in DOM order,
    // and the story panel is not absolutely positioned over the room.
    setViewport(375, 812);
    renderLayout(<section data-testid='story-panel'>story</section>);

    const slot = screen.getByTestId('room-slot');
    const panel = screen.getByTestId('story-panel');
    expect(slot.parentElement).toHaveClass('flex-col');
    expect(slot.nextElementSibling).not.toBeNull();
    expect(slot.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(panel.closest('.absolute')).toBeNull();
  });

  it('switches from row to column on resize', () => {
    // Given a 1280 x 800 viewport (docked row),
    // when the window is resized to 375 wide and a resize event fires,
    // then the room slot's container switches from flex-row to flex-col.
    setViewport(1280, 800);
    renderLayout(<section data-testid='story-panel'>story</section>);
    expect(screen.getByTestId('room-slot').parentElement).toHaveClass('flex-row');

    setViewport(375, 800);
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(screen.getByTestId('room-slot').parentElement).toHaveClass('flex-col');
  });
});
