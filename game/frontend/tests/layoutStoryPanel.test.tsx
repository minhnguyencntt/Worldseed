// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameLayout } from '../src/components/GameLayout';
import { STORY_PANEL_DOCKED_WIDTH_PX, StoryPanel } from '../src/components/StoryPanel';
import { useGameStore } from '../src/store/gameStore';
import { BODY_FONT_FAMILY, fontGrid } from '../src/theme/fonts';
import { dockedSlots } from '../src/layout/storyPanelLayout';
import { ROOM_FRAME_BORDER_PX, ROOM_H, ROOM_W } from '../src/layout/roomLayout';
import { HEADER_HEIGHT, PANE_BREAKPOINT_PX, roomPaneRect, sheetHeightFor, storyPanelRect } from '../src/components/canvasRect';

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
      inventoryLog={<div data-testid='inventory-log' />}
    />,
  );
}

// Pane rectangle read from the inline style GameLayout sets on the story pane.
function parsePx(el: HTMLElement) {
  return {
    left: parseFloat(el.style.left),
    top: parseFloat(el.style.top),
    width: parseFloat(el.style.width),
    height: parseFloat(el.style.height),
  };
}

// Room pane geometry for a viewport, using the same inputs GameLayout passes to storyPanelRect.
function roomAt(width: number, height: number) {
  return roomPaneRect({
    viewportWidth: width,
    viewportHeight: height,
    headerHeight: HEADER_HEIGHT,
    placement: width < PANE_BREAKPOINT_PX ? 'bottom-sheet' : 'docked',
    sheetHeight: sheetHeightFor(width, height),
  });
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
    // then the story pane sits to the right of the room pane, starting at the room's top edge.
    setViewport(1280, 800);
    renderLayout(<section data-testid='story-panel'>story</section>);

    const story = parsePx(screen.getByTestId('story-pane'));
    const room = roomAt(1280, 800);
    expect(story.left).toBeGreaterThanOrEqual(room.x + room.width);
    expect(story.top).toBe(room.y);
    expect(screen.getByTestId('story-panel')).toBeInTheDocument();
  });

  it('keeps the room slot inside the same row as the story panel at 1280px', () => {
    // Given a 1280 x 800 viewport,
    // when GameLayout renders,
    // then the room pane and the story pane share one band from the header down to the window bottom.
    setViewport(1280, 800);
    renderLayout(<section data-testid='story-panel'>story</section>);

    const story = parsePx(screen.getByTestId('story-pane'));
    const room = roomAt(1280, 800);
    expect(story.top).toBe(room.y);
    expect(room.y + room.height).toBeLessThanOrEqual(800);
    expect(story.top + story.height).toBeLessThanOrEqual(800);
  });
});

describe('GameLayout bottom-sheet placement (REQ-SG23-2)', () => {
  afterEach(() => {
    cleanup();
  });

  it('lays the story sheet over the lower part of the room at 375px', () => {
    // Given a 375 x 812 viewport (bottom-sheet placement),
    // when GameLayout renders with a room and a story panel,
    // then the story pane is full width, sits inside the room pane and ends at the viewport bottom,
    // because the room pane now runs to the viewport bottom (REQ-017 full-viewport panes).
    setViewport(375, 812);
    renderLayout(<section data-testid='story-panel'>story</section>);

    const story = parsePx(screen.getByTestId('story-pane'));
    const room = roomAt(375, 812);
    expect(room.y + room.height).toBe(812);
    expect(story.top).toBeGreaterThanOrEqual(room.y);
    expect(story.top + story.height).toBe(812);
    expect(story.width).toBe(375);
  });

  it('switches from row to column on resize', () => {
    // Given a 375 x 812 viewport (bottom sheet),
    // when the window is resized to 1280 wide and a resize event fires,
    // then the story pane moves from below the room (left 0) to beside it.
    setViewport(375, 812);
    renderLayout(<section data-testid='story-panel'>story</section>);
    const storyAt375 = parsePx(screen.getByTestId('story-pane'));
    expect(storyAt375.left).toBe(0);

    setViewport(1280, 800);
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    const storyAt1280 = parsePx(screen.getByTestId('story-pane'));
    expect(storyAt1280.left).toBeGreaterThanOrEqual(960);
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

describe('GameLayout pane fill and body font (REQ-SG-1.2)', () => {
  afterEach(() => {
    cleanup();
  });

  const checkStoryPane = (W: number, H: number) => {
      // Given the viewport, when GameLayout renders, then the story pane matches storyPanelRect,
      // the pane ends at the viewport bottom and the room pane has no band below it.
      setViewport(W, H);
      renderLayout(<section data-testid='story-panel'>story</section>);
      const input = {
        viewportWidth: W,
        viewportHeight: H,
        headerHeight: HEADER_HEIGHT,
        placement: (W < PANE_BREAKPOINT_PX ? 'bottom-sheet' : 'docked') as 'docked' | 'bottom-sheet',
        sheetHeight: sheetHeightFor(W, H),
      };
      const expected = storyPanelRect(input).story;
      const story = parsePx(screen.getByTestId('story-pane'));
      expect(story).toEqual({ left: expected.x, top: expected.y, width: expected.width, height: expected.height });
      if (W >= PANE_BREAKPOINT_PX) {
        expect(story.top).toBe(HEADER_HEIGHT);
        const inv = parsePx(screen.getByTestId('inventory-log-pane'));
        expect(inv.top + inv.height).toBe(H);
      } else {
        expect(story.top + story.height).toBe(H);
      }
      const room = roomAt(W, H);
      expect(room.y + room.height).toBe(H);
  };

  const checkBodyText = (W: number, H: number) => {
      // Given the viewport and the hydrated store, when StoryPanel renders,
      // then the dialogue line is in the body font at the body grid size with line height 1.5.
      setViewport(W, H);
      useGameStore.getState().hydrate();
      const { container } = render(<StoryPanel />);
      const line = container.querySelector('.narration-body') as HTMLElement;
      const cs = getComputedStyle(line);
      expect(cs.fontFamily.replace(/["'\s]/g, '')).toBe(BODY_FONT_FAMILY.replace(/["'\s]/g, ''));
      expect(parseFloat(cs.fontSize)).toBeGreaterThanOrEqual(fontGrid.body);
      expect(parseFloat(cs.lineHeight)).toBeGreaterThanOrEqual(1.5);
  };

  it('story pane equals storyPanelRect and the room pane reaches the viewport bottom at 375x812', () => checkStoryPane(375, 812));
  it('story pane equals storyPanelRect and the room pane reaches the viewport bottom at 1440x900', () => checkStoryPane(1440, 900));
  it('story panel body text uses BODY_FONT_FAMILY at 16px or more at 375x812', () => checkBodyText(375, 812));
  it('story panel body text uses BODY_FONT_FAMILY at 16px or more at 1440x900', () => checkBodyText(1440, 900));
});
