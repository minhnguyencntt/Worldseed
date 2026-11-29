// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement } from 'react';
import { render, cleanup } from '@testing-library/react';
import * as canvasRectModule from '../src/components/canvasRect';
import { canvasRect, computeZoom, roomPaneRect, storyPanelRect, HEADER_HEIGHT } from '../src/components/canvasRect';
import type { Rect } from '../src/components/canvasRect';
import { ROOM_W, ROOM_H } from '../src/layout/roomLayout';

vi.mock('../src/store/gameStore', () => ({
  useGameStore: (sel: (s: unknown) => unknown) => sel({ state: { inventory: [], history: [] } }),
}));
vi.mock('../src/store/sessionStore', () => {
  const state = { openTab: 'inventory', setSession: vi.fn(), storyLog: [] };
  const useSessionStore = Object.assign((sel: (s: unknown) => unknown) => sel(state), { getState: () => state });
  return { useSessionStore };
});
vi.mock('../src/runtime/sessionAutosave', () => ({ notifySession: vi.fn() }));

afterEach(cleanup);

const WIDTHS = [360, 390, 768, 1024, 1440, 1920];
const HEIGHTS = [640, 1080];
const GAP: number = (canvasRectModule as unknown as { PANE_GAP?: number }).PANE_GAP ?? 0;

function input(W: number, H: number) {
  const mobile = W < 768;
  return {
    viewportWidth: W,
    viewportHeight: H,
    headerHeight: HEADER_HEIGHT,
    placement: (mobile ? 'bottom-sheet' : 'docked') as 'docked' | 'bottom-sheet',
    sheetHeight: mobile ? Math.round((H - HEADER_HEIGHT) / 2) : 0,
  };
}

// storyPanelRect is expected to return the story pane and the inventory/log pane.
function sidePanes(W: number, H: number): { story: Rect; inventory: Rect } {
  const r = storyPanelRect(input(W, H)) as unknown as Record<string, Rect>;
  return { story: r.story, inventory: r.inventory ?? r.inventoryLog };
}

// Room pane: left edge 0, under the header, everything left of the side column.
function roomPane(W: number, H: number): Rect {
  const r = roomPaneRect(input(W, H));
  return { x: r.x, y: r.y, width: r.width, height: r.height };
}

function intersects(a: Rect, b: Rect) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

describe('side column width', () => {
  it('side column is 320 to 400 px at 1024 and above and room pane left edge is 0', () => {
    for (const W of [1024, 1440, 1920]) {
      const { story } = sidePanes(W, 900);
      const room = roomPane(W, 900);
      expect(story.width, `W=${W}`).toBeGreaterThanOrEqual(320);
      expect(story.width, `W=${W}`).toBeLessThanOrEqual(400);
      expect(room.x).toBe(0);
      expect(room.width).toBe(W - story.width - GAP);
      expect(story.x, `W=${W}`).toBe(room.x + room.width + GAP);
    }
  });
});

describe('768 to 1023 side column', () => {
  it('side column is 320 px at 768 and 1023', () => {
    for (const W of [768, 1023]) {
      const { story } = sidePanes(W, 900);
      expect(story.width, `W=${W}`).toBe(320);
      expect(roomPane(W, 900).width).toBe(W - 320 - GAP);
    }
  });
});

describe('mobile stacking', () => {
  it('below 768 px room is full width on top and only one bottom pane shows', () => {
    for (const W of [360, 390]) {
      const H = 800;
      const { story, inventory } = sidePanes(W, H);
      const canvas = canvasRect(input(W, H));
      expect(roomPane(W, H).width).toBe(W);
      expect(roomPane(W, H).y).toBe(HEADER_HEIGHT);
      expect(canvas.y, `W=${W}`).toBeGreaterThanOrEqual(HEADER_HEIGHT);
      expect(story.y, `W=${W}`).toBe(inventory.y);
      expect(story.height).toBe(inventory.height);
      expect(roomPane(W, H).y + roomPane(W, H).height, `W=${W}`).toBe(H);
    }
  });
});

describe('header offset', () => {
  it('pane top sits HEADER_HEIGHT below the header at 375x812 and 1440x900', () => {
    for (const [W, H] of [[375, 812], [1440, 900]]) {
      expect(roomPane(W, H).y, `W=${W}`).toBe(HEADER_HEIGHT);
      expect(canvasRect(input(W, H)).y, `W=${W}`).toBeGreaterThanOrEqual(HEADER_HEIGHT);
      expect(sidePanes(W, H).story.y, `W=${W}`).toBeGreaterThanOrEqual(HEADER_HEIGHT);
    }
  });
});

describe('computeZoom', () => {
  it('computeZoom returns the largest whole scale that fits both dimensions', () => {
    expect(ROOM_W).toBe(480);
    expect(ROOM_H).toBe(270);
    expect(computeZoom(1000, 600)).toBe(2);
    expect(computeZoom(100, 100)).toBe(1);
    expect(computeZoom(960, 540)).toBe(2);
  });
});

describe('canvas centred', () => {
  it('canvas rect is centred in the room pane', () => {
    for (const W of WIDTHS) {
      for (const H of HEIGHTS) {
        const room = roomPane(W, H);
        const c = canvasRect(input(W, H));
        const left = c.x - room.x;
        const right = room.x + room.width - c.x - c.width;
        expect(Math.abs(left - right), `W=${W} H=${H}`).toBeLessThanOrEqual(1);
        expect(c.width % ROOM_W, `W=${W} H=${H} whole scale`).toBe(0);
      }
    }
  });
});

describe('overlap', () => {
  it('all panes lie inside the window and do not overlap', () => {
    for (const W of WIDTHS) {
      for (const H of HEIGHTS) {
        const { story, inventory } = sidePanes(W, H);
        const rects: Rect[] = [roomPane(W, H), story];
        if (W >= 768) rects.push(inventory); // below 768 the story and inventory/log share one slot, over the room pane
        if (W < 768) rects.pop(); // below 768 the bottom sheet sits over the room pane that fills to the bottom
        rects.forEach((r) => {
          expect(r.x, `W=${W} H=${H}`).toBeGreaterThanOrEqual(0);
          expect(r.y).toBeGreaterThanOrEqual(0);
          expect(r.x + r.width).toBeLessThanOrEqual(W);
          expect(r.y + r.height).toBeLessThanOrEqual(H);
        });
        if (W < 768) continue;
        for (let i = 0; i < rects.length; i++)
          for (let j = i + 1; j < rects.length; j++)
            expect(intersects(rects[i], rects[j]), `W=${W} H=${H} ${i}/${j}`).toBe(false);
      }
    }
  });
});

describe('tabs', () => {
  it('tab bar bounding box lies inside the inventory/log pane', async () => {
    const { GameLayout } = await import('../src/components/GameLayout');
    const { GameTabs } = await import('../src/components/GameTabs');
    // The inventory/log pane is only rendered at 768 px and wider (GameLayout), so the tab bar is checked there.
    for (const W of [1024, 1440]) {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: W });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });
      const { container, unmount } = render(
        createElement(GameLayout, {
          scene: createElement('div'),
          story: createElement('div'),
          inventoryLog: createElement(GameTabs, { tabs: ['story', 'log', 'inventory'], active: 'inventory', onChange: () => {} }),
        }),
      );
      const pane = container.querySelector('[data-testid="inventory-log-pane"]') as HTMLElement | null;
      expect(pane, `W=${W} inventory/log pane`).not.toBeNull();
      const tabs = pane!.querySelector('[data-ui-block="tabs"]');
      expect(tabs, `W=${W} tab bar inside pane`).not.toBeNull();
      expect(pane!.contains(tabs)).toBe(true);
      unmount();
    }
  });
});

describe('panes fill the viewport (REQ-SG-1.2)', () => {
  const checkRoomPanesFillViewport = (W: number, H: number) => {
      // Given the viewport, when the pane rects are computed,
      // then the room pane runs from HEADER_HEIGHT to H with no band above or below, and (768+) the side panes do too.
      const room = roomPaneRect(input(W, H));
      expect(room.y, 'no band above the room').toBe(HEADER_HEIGHT);
      expect(room.y + room.height, 'no band below the room').toBe(H);
      expect(room.height).toBe(H - HEADER_HEIGHT);
      const { story, inventory } = sidePanes(W, H);
      expect(story.y + story.height === H || inventory.y + inventory.height === H).toBe(true);
      expect(inventory.y + inventory.height, 'side panes end at the viewport bottom').toBe(H);
      if (W >= 768) {
        expect(story.y, 'story pane starts under the header').toBe(HEADER_HEIGHT);
        expect(inventory.y, 'inventory pane follows the story pane after one gap').toBe(story.y + story.height + GAP);
        expect(inventory.y + inventory.height).toBe(H);
      }
  };
  it('room pane bottom equals the viewport height and side panes span HEADER_HEIGHT to the bottom at 375x812', () => checkRoomPanesFillViewport(375, 812));
  it('room pane bottom equals the viewport height and side panes span HEADER_HEIGHT to the bottom at 1440x900', () => checkRoomPanesFillViewport(1440, 900));
  it('room pane bottom equals the viewport height and side panes span HEADER_HEIGHT to the bottom at 768x1024', () => checkRoomPanesFillViewport(768, 1024));
});
