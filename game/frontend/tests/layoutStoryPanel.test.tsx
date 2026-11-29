// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameLayout } from '../src/components/GameLayout';
import { STORY_PANEL_DOCKED_WIDTH_PX, StoryPanel } from '../src/components/StoryPanel';
import { useGameStore } from '../src/store/gameStore';
import { dockedSlots } from '../src/layout/storyPanelLayout';
import { ROOM_FRAME_BORDER_PX, ROOM_H, ROOM_W } from '../src/layout/roomLayout';

// The Phaser room needs a canvas, so the room host is replaced by a plain div.
vi.mock('../src/components/PhaserHost', () => ({ PhaserHost: () => <div data-testid='room' /> }));
vi.mock('phaser', () => ({ default: {} }));
vi.mock('../src/phaser/createGame', () => ({
  createGame: vi.fn(() => ({ scale: { setZoom: vi.fn(), refresh: vi.fn() }, destroy: vi.fn() })),
}));
vi.mock('../src/theme/loadFonts', () => ({ loadFonts: vi.fn(() => Promise.resolve()) }));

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

type Rect = { x: number; y: number; w: number; h: number };

// Strict overlap: rectangles that only share an edge do not intersect.
const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('docked story panel does not cover the room centre (REQ-SG2-3)', () => {
  afterEach(() => {
    cleanup();
  });

  it('docked panel rectangle does not intersect the centre at 1280x800', async () => {
    // Given a 1280 x 800 viewport and the room slot computed by the layout,
    // when the docked panel rectangle is placed at the right edge with the docked width,
    // then the panel does not intersect the middle half of the room (the centre rectangle).
    setViewport(1280, 800);
    // The pure docked layout lives in src/layout/storyPanelLayout.ts; it is imported
    // dynamically so the rectangle maths is read from the real module at test time.
    const layoutModule = '../src/layout/storyPanelLayout';
    const { dockedSlots } = await import(/* @vite-ignore */ layoutModule);
    const slots = dockedSlots(1280, 800) as { room: Rect; panel: Rect };
    const room = slots.room;

    const centreRect: Rect = {
      x: room.x + room.w * 0.25,
      y: room.y + room.h * 0.25,
      w: room.w * 0.5,
      h: room.h * 0.5,
    };
    const panelRect: Rect = {
      x: 1280 - STORY_PANEL_DOCKED_WIDTH_PX,
      y: room.y,
      w: STORY_PANEL_DOCKED_WIDTH_PX,
      h: room.h,
    };

    expect(overlaps(panelRect, centreRect)).toBe(false);
  });
});

describe('docked StoryPanel width (REQ-SG2-3)', () => {
  afterEach(() => {
    cleanup();
  });

  it('docked StoryPanel root width is 320px', () => {
    // Given a 1280 x 800 viewport (docked placement) and the store hydrated,
    // when StoryPanel renders,
    // then its root element has an inline width of STORY_PANEL_DOCKED_WIDTH_PX.
    setViewport(1280, 800);
    useGameStore.getState().hydrate();
    const { container } = render(<StoryPanel />);

    const root = container.firstElementChild as HTMLElement;
    expect(root.style.width).toBe(`${STORY_PANEL_DOCKED_WIDTH_PX}px`);
  });
});

describe('dockedSlots room rect', () => {
  it('dockedSlots room rect is zoomed room plus border', () => {
    // Given viewports of 1280x720 and 1000x600,
    // when dockedSlots computes the room rect,
    // then room size minus the border on both sides is the same whole multiple of ROOM_W and ROOM_H.
    for (const [w, h] of [[1280, 720], [1000, 600]]) {
      const { room } = dockedSlots(w, h);
      const innerW = room.w - 2 * ROOM_FRAME_BORDER_PX;
      const innerH = room.h - 2 * ROOM_FRAME_BORDER_PX;
      const zoom = innerW / ROOM_W;
      expect(Number.isInteger(zoom)).toBe(true);
      expect(zoom).toBeGreaterThanOrEqual(1);
      expect(innerH / ROOM_H).toBe(zoom);
    }
  });
});

describe('PhaserHost room frame', () => {
  afterEach(() => {
    cleanup();
  });

  it('PhaserHost renders the room frame around the canvas', async () => {
    // Given a 1280x720 viewport and Phaser mocked,
    // when PhaserHost renders,
    // then a room-frame element exists whose width equals the dockedSlots room width.
    setViewport(1280, 720);
    const { PhaserHost } = await vi.importActual<typeof import('../src/components/PhaserHost')>(
      '../src/components/PhaserHost',
    );
    render(<PhaserHost />);
    const frame = screen.getByTestId('room-frame');
    expect(frame).toBeInTheDocument();
    expect(frame.style.width).toBe(`${dockedSlots(1280, 720).room.w}px`);
  });
});
