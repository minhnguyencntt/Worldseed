import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectOverlay } from '../src/components/ObjectOverlay';
import { canvasRect as storyCanvasRect, storyPanelRect } from '../src/components/canvasRect';
import { actionGroupRect } from '../src/lib/anchor';
import { storyPanelPlacement } from '../src/layout/storyPanelPlacement';
import { labelAnchor, type Rect } from '../src/ui-layout/labelAnchor';
import { useGameStore } from '../src/store/gameStore';
import { useUiStore } from '../src/store/uiStore';
import { sceneSpec } from '../src/runtime/content';

// Only labelAnchor is spied on; the real implementation still runs, so the component's placement is exercised.
// The component imports labelAnchor from ui-layout, so that is the module the spy must replace.
vi.mock('../src/ui-layout/labelAnchor', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/ui-layout/labelAnchor')>();
  return { ...actual, labelAnchor: vi.fn(actual.labelAnchor) };
});

// Strict overlap test with the same rule as rectsIntersect in objectOverlay.test.tsx: edge-sharing rectangles do not intersect.
function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

const OBJECT_BOUNDS: Rect = { x: 560, y: 300, width: 160, height: 120 };
const LABEL_SIZE = { width: 120, height: 20 };
const ACTION_GROUP_SIZE = { width: 200, height: 40 };
const HEADER_HEIGHT = 0;
const COLLAPSED_SHEET_HEIGHT = 56;

interface Case {
  name: string;
  viewportWidth: number;
  viewportHeight: number;
  sheetHeight: (placement: ReturnType<typeof storyPanelPlacement>) => number;
}

const cases: Case[] = [
  {
    name: '1280x800 docked',
    viewportWidth: 1280,
    viewportHeight: 800,
    sheetHeight: () => 0,
  },
  {
    name: '375x812 bottom sheet collapsed',
    viewportWidth: 375,
    viewportHeight: 812,
    sheetHeight: () => COLLAPSED_SHEET_HEIGHT,
  },
  {
    name: '375x812 bottom sheet expanded',
    viewportWidth: 375,
    viewportHeight: 812,
    sheetHeight: (placement) => (placement.kind === 'bottom-sheet' ? placement.expandedHeight : 0),
  },
];

describe('label and action group clear the story panel', () => {
  beforeEach(() => {
    vi.mocked(labelAnchor).mockClear();
    useGameStore.getState().hydrate();
    useGameStore.getState().setFocusedObject(null);
  });

  // Vitest runs without globals, so RTL does not clean up on its own; unmount between tests.
  afterEach(() => {
    cleanup();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: undefined });
  });

  for (const c of cases) {
    it(`keeps the label and action group out of the story panel at ${c.name}`, () => {
      const placement = storyPanelPlacement(c.viewportWidth, c.viewportHeight);
      const sheetHeight = c.sheetHeight(placement);
      const input = {
        viewportWidth: c.viewportWidth,
        viewportHeight: c.viewportHeight,
        headerHeight: HEADER_HEIGHT,
        placement: placement.kind,
        sheetHeight,
      };
      const canvas = storyCanvasRect(input);
      const panelViewport = storyPanelRect(input);
      // Convert the panel from viewport to canvas coordinates by removing the canvas origin.
      const panel: Rect = {
        x: panelViewport.story.x - canvas.x,
        y: panelViewport.story.y - canvas.y,
        width: panelViewport.story.width,
        height: panelViewport.story.height,
      };

      const label = labelAnchor(OBJECT_BOUNDS, canvas, panel, LABEL_SIZE);
      const labelRect: Rect = { x: label.x, y: label.y, width: LABEL_SIZE.width, height: LABEL_SIZE.height };
      const group = actionGroupRect(labelRect, ACTION_GROUP_SIZE, panel, canvas);

      // labelRect and group are in viewport coordinates, so compare them against the story rect in viewport coordinates (panelViewport.story).
      expect(intersects(labelRect, panelViewport.story)).toBe(false);
      expect(intersects(group, panelViewport.story)).toBe(false);
    });
  }

  it('ObjectOverlay passes the story panel rectangle to labelAnchor', () => {
    const viewportWidth = 375;
    const viewportHeight = 812;
    const originalWidth = window.innerWidth;
    const originalHeight = window.innerHeight;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: viewportWidth });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: viewportHeight });
    window.dispatchEvent(new Event('resize'));

    try {
      const firstId = sceneSpec.objects[0].id;
      useUiStore.setState({ canvasLayout: { left: 0, top: 0, zoom: 1, dpr: 1 } });
      render(<ObjectOverlay />);
      act(() => {
        useGameStore.getState().setFocusedObject(firstId);
      });

      const calls = vi.mocked(labelAnchor).mock.calls;
      expect(calls.length).toBeGreaterThan(0);
      const panelArg = calls[calls.length - 1][2];
      expect(panelArg).not.toBeNull();
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalHeight });
    }
  });
});
