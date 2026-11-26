import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectOverlay } from '../src/components/ObjectOverlay';
import { sceneSpec } from '../src/runtime/content';
import { useGameStore } from '../src/store/gameStore';
import { useUiStore } from '../src/store/uiStore';
import { labelAnchor, type Rect } from '../src/ui-layout/labelAnchor';

// Scenario: the focused object is `bed`. The test pins its position and bounds in the bundled spec so the
// overlay's object rectangle is exactly the bounds given in each case (zoom 1, dpr 1, no offset, scale 1).
const BED_ID = 'bed';
const CANVAS_LAYOUT = { left: 0, top: 0, zoom: 1, dpr: 1 };
// jsdom measures every element as 0x0, so the label size is stubbed to a fixed non-zero size.
const LABEL_SIZE = { width: 96, height: 24 };

const bedSpec = sceneSpec.objects.find((o) => o.id === BED_ID)!;
const originalPosition = { ...bedSpec.position };
const originalScale = bedSpec.scale;
const originalBounds = bedSpec.interactionBounds ? { ...bedSpec.interactionBounds } : undefined;

function pinBedBounds(bounds: { x: number; y: number; width: number; height: number }) {
  bedSpec.position = { x: 0, y: 0 };
  bedSpec.scale = 1;
  bedSpec.interactionBounds = { ...bounds };
}

function setViewport(width: number, height: number) {
  window.innerWidth = width;
  window.innerHeight = height;
}

// The overlay computes the canvas rectangle from window size, and the object rectangle from the pinned bounds.
function expectedFor(bounds: { x: number; y: number; width: number; height: number }, width: number, height: number) {
  const objectRect: Rect = { ...bounds };
  const canvasRect: Rect = { x: 0, y: 0, width, height };
  return labelAnchor(objectRect, canvasRect, null, LABEL_SIZE);
}

function renderFocusedBed() {
  render(<ObjectOverlay />);
  act(() => {
    useGameStore.getState().setFocusedObject(BED_ID);
  });
}

describe('ObjectOverlay places the label and action group at the labelAnchor result', () => {
  const originalInnerWidth = window.innerWidth;
  const originalInnerHeight = window.innerHeight;

  beforeEach(() => {
    useGameStore.getState().hydrate();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: CANVAS_LAYOUT });
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.getAttribute('data-testid') === 'object-label' ? LABEL_SIZE.width : 0;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.getAttribute('data-testid') === 'object-label' ? LABEL_SIZE.height : 0;
    });
  });

  // Vitest runs without globals, so RTL does not clean up on its own; unmount between tests so queries see one overlay.
  afterEach(() => {
    cleanup();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: undefined });
    setViewport(originalInnerWidth, originalInnerHeight);
    bedSpec.position = { ...originalPosition };
    bedSpec.scale = originalScale;
    bedSpec.interactionBounds = originalBounds ? { ...originalBounds } : undefined;
  });

  it('given a 1280x800 canvas and bounds x 600, y 300, width 80, height 60, when the object is focused, then the label and action group inline left and top equal labelAnchor', () => {
    const bounds = { x: 600, y: 300, width: 80, height: 60 };
    pinBedBounds(bounds);
    setViewport(1280, 800);
    const expected = expectedFor(bounds, 1280, 800);

    renderFocusedBed();

    const label = screen.getByTestId('object-label');
    const actions = screen.getByTestId('object-actions');
    expect(label.style.left).toBe(`${expected.x}px`);
    expect(label.style.top).toBe(`${expected.y}px`);
    expect(actions.style.left).toBe(`${expected.x}px`);
    expect(actions.style.top).toBe(`${expected.y}px`);
  });

  it('given a 375x812 canvas and bounds near the bottom edge, when the object is focused, then the label and action group inline left and top equal labelAnchor', () => {
    const bounds = { x: 140, y: 740, width: 80, height: 60 };
    pinBedBounds(bounds);
    setViewport(375, 812);
    const expected = expectedFor(bounds, 375, 812);

    renderFocusedBed();

    const label = screen.getByTestId('object-label');
    const actions = screen.getByTestId('object-actions');
    expect(label.style.left).toBe(`${expected.x}px`);
    expect(label.style.top).toBe(`${expected.y}px`);
    expect(actions.style.left).toBe(`${expected.x}px`);
    expect(actions.style.top).toBe(`${expected.y}px`);
  });
});
