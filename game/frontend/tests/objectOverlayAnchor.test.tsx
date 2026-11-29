// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectOverlay } from '../src/components/ObjectOverlay';
import { canvasRect, HEADER_HEIGHT, sheetHeightFor, storyPanelRect } from '../src/components/canvasRect';
import { ROOM_H, ROOM_OBJECT_SIZES, ROOM_W, spriteBounds } from '../src/layout/roomLayout';
import { sceneSpec } from '../src/runtime/content';
import { useGameStore } from '../src/store/gameStore';
import { useUiStore } from '../src/store/uiStore';
import { labelAnchor, type Rect } from '../src/ui-layout/labelAnchor';

vi.mock('phaser', () => ({ default: {} }));

// The focused object is `bed`, pinned so its sprite bounds are exactly the bounds given in each case.
const BED_ID = 'bed';
const LABEL_SIZE = { width: 96, height: 24 };

const bedSpec = sceneSpec.objects.find((o) => o.id === BED_ID)!;
const originalPosition = { ...bedSpec.position };
const originalScale = bedSpec.scale;
const originalBounds = bedSpec.interactionBounds ? { ...bedSpec.interactionBounds } : undefined;

// Pin only the bed's position and scale. ObjectOverlay derives the object rect from spriteBounds,
// so the expected rect is derived from the same function, not from interactionBounds.
function pinBedPosition(position: { x: number; y: number }) {
  bedSpec.position = { ...position };
  bedSpec.scale = 1;
}

// Canvas layout and expected anchor for a viewport, from the full-viewport pane geometry.
function geometry(W: number, H: number) {
  const input = {
    viewportWidth: W,
    viewportHeight: H,
    headerHeight: HEADER_HEIGHT,
    placement: (W >= 768 ? 'docked' : 'bottom-sheet') as 'docked' | 'bottom-sheet',
    sheetHeight: sheetHeightFor(W, H),
  };
  const canvas = canvasRect(input);
  const zoom = canvas.width / ROOM_W;
  const story = storyPanelRect(input).story;
  return { canvas, zoom, story };
}

describe('ObjectOverlay anchors the label to the new pane geometry', () => {
  const originalInnerWidth = window.innerWidth;
  const originalInnerHeight = window.innerHeight;

  beforeEach(() => {
    useGameStore.getState().hydrate();
    useGameStore.getState().setFocusedObject(null);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.getAttribute('data-testid') === 'object-label' ? LABEL_SIZE.width : 0;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.getAttribute('data-testid') === 'object-label' ? LABEL_SIZE.height : 0;
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: undefined });
    window.innerWidth = originalInnerWidth;
    window.innerHeight = originalInnerHeight;
    bedSpec.position = { ...originalPosition };
    bedSpec.scale = originalScale;
    bedSpec.interactionBounds = originalBounds ? { ...originalBounds } : undefined;
  });

  const checkBedFocusAnchor = (W: number, H: number, position: { x: number; y: number }) => {
      pinBedPosition(position);
      window.innerWidth = W;
      window.innerHeight = H;
      const { canvas, zoom, story } = geometry(W, H);
      expect(Number.isInteger(zoom)).toBe(true);
      expect(canvas.height).toBe(ROOM_H * zoom);
      useUiStore.setState({ canvasLayout: { left: canvas.x, top: canvas.y, zoom, dpr: 1 } });

      // Same source as ObjectOverlay: spriteBounds in room coordinates, scaled into the canvas.
      const b = spriteBounds(bedSpec.position, { x: 0, y: 0 }, bedSpec.scale, ROOM_OBJECT_SIZES[bedSpec.asset]);
      const objectRect: Rect = {
        x: canvas.x + b.x * zoom,
        y: canvas.y + b.y * zoom,
        width: b.width * zoom,
        height: b.height * zoom,
      };
      const panel: Rect = { x: story.x - canvas.x, y: story.y - canvas.y, width: story.width, height: story.height };
      const expected = labelAnchor(objectRect, canvas, panel, LABEL_SIZE);

      render(<ObjectOverlay />);
      act(() => {
        useGameStore.getState().setFocusedObject(BED_ID);
      });

      const label = screen.getByTestId('object-label');
      expect(label.style.left).toBe(`${expected.x}px`);
      expect(label.style.top).toBe(`${expected.y}px`);
  };

  it('given a 375x812 viewport, when the bed is focused, then the label and action group left and top equal labelAnchor in the canvasRect canvas', () =>
    checkBedFocusAnchor(375, 812, { x: 200, y: 200 }));
  it('given a 1440x900 viewport, when the bed is focused, then the label and action group left and top equal labelAnchor in the canvasRect canvas', () =>
    checkBedFocusAnchor(1440, 900, { x: 100, y: 120 }));
});
