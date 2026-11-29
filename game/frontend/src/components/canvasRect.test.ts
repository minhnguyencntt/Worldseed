import { createElement } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ObjectOverlay } from './ObjectOverlay';
import { sceneSpec } from '../runtime/content';
import { useGameStore } from '../store/gameStore';
import { useUiStore } from '../store/uiStore';
import { labelAnchor } from '../ui-layout/labelAnchor';
import { storyPanelPlacement } from '../layout/storyPanelPlacement';
import { ROOM_OBJECT_SIZES, spriteBounds } from '../layout/roomLayout';
import { storyPanelRect } from './canvasRect';

vi.mock('phaser', () => ({ default: {} }));

import { canvasRect, computeZoom, HEADER_HEIGHT, roomPaneRect } from './canvasRect';
import { ROOM_H, ROOM_W } from '../layout/roomLayout';
import { screenToGame } from '../phaser/pointerMapping';

describe('computeZoom', () => {
  it('computeZoom is a whole number', () => {
    for (const [w, h] of [[1280, 720], [1000, 600], [1366, 768], [800, 450]]) {
      const z = computeZoom({ width: w, height: h });
      expect(Number.isInteger(z)).toBe(true);
      expect(z).toBe(Math.max(1, Math.floor(Math.min(w / ROOM_W, h / ROOM_H))));
    }
    expect(computeZoom({ width: ROOM_W - 100, height: ROOM_H - 100 })).toBe(1);
  });

  it('computeZoom returns an integer for 1280x720, 1000x600, 1366x768, 800x450 and 1 below the room', () => {
    // Given four common viewports, When zoom is computed, Then it is the floored fit and an integer.
    for (const [w, h] of [[1280, 720], [1000, 600], [1366, 768], [800, 450]]) {
      const z = computeZoom({ width: w, height: h });
      expect(Number.isInteger(z)).toBe(true);
      expect(z).toBe(Math.floor(Math.min(w / ROOM_W, h / ROOM_H)));
    }
    expect(computeZoom({ width: ROOM_W - 1, height: ROOM_H - 1 })).toBe(1);
  });
});

describe('canvasRect', () => {
  it('canvas rect sits inside the frame border', () => {
    const rect = canvasRect({
      viewportWidth: 1280,
      viewportHeight: 720,
      headerHeight: HEADER_HEIGHT,
      placement: 'bottom-sheet',
      sheetHeight: 0,
    });
    const zoom = rect.width / ROOM_W;
    expect(Number.isInteger(zoom)).toBe(true);
    expect(rect.width).toBe(ROOM_W * zoom);
    expect(rect.height).toBe(ROOM_H * zoom);
    // The room is centred in the room pane (952 x 664 at y = HEADER_HEIGHT), at zoom 1: x = 236, y = 253.
    const pane = roomPaneRect({
      viewportWidth: 1280,
      viewportHeight: 720,
      headerHeight: HEADER_HEIGHT,
      placement: 'bottom-sheet',
      sheetHeight: 0,
    });
    expect(rect.x).toBe(pane.x + Math.floor((pane.width - ROOM_W) / 2));
    expect(rect.y).toBe(pane.y + Math.floor((pane.height - ROOM_H) / 2));
    expect(rect.x).toBeGreaterThanOrEqual(pane.x);
    expect(rect.y).toBeGreaterThanOrEqual(pane.y);
    const p = screenToGame(
      rect.x + rect.width / 2,
      rect.y + rect.height / 2,
      { left: rect.x, top: rect.y, width: rect.width, height: rect.height },
      ROOM_W,
      ROOM_H,
    );
    expect(p?.x).toBe(ROOM_W / 2);
  });
});

describe('canvasRect inside the room slot', () => {
  it('canvas rect sits inside the frame by ROOM_FRAME_BORDER_PX', () => {
    const rect = canvasRect({
      viewportWidth: 1280,
      viewportHeight: 720,
      headerHeight: 0,
      placement: 'docked',
      sheetHeight: 0,
    });
    const zoom = rect.width / ROOM_W;
    expect(Number.isInteger(zoom)).toBe(true);
    expect(rect.width).toBe(ROOM_W * zoom);
    expect(rect.height).toBe(ROOM_H * zoom);
    // Room pane at 1280x720 with header 0: 952 x 720. At zoom 1 the room is centred: x = 236, y = 125.
    const pane = roomPaneRect({
      viewportWidth: 1280,
      viewportHeight: 720,
      headerHeight: 0,
      placement: 'docked',
      sheetHeight: 0,
    });
    expect(rect.x).toBe(pane.x + Math.floor((pane.width - rect.width) / 2));
    expect(rect.y).toBe(pane.y + Math.floor((pane.height - rect.height) / 2));
    expect(rect.x + rect.width).toBeLessThanOrEqual(pane.x + pane.width);
    expect(rect.y + rect.height).toBeLessThanOrEqual(pane.y + pane.height);
  });
});

describe('overlay rect', () => {
  afterEach(() => {
    cleanup();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: undefined });
    vi.restoreAllMocks();
  });

  it('object overlay rect equals spriteBounds times zoom', () => {
    window.innerWidth = 1280;
    window.innerHeight = 720;
    const LABEL = { width: 96, height: 24 };
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.getAttribute('data-testid') === 'object-label' ? LABEL.width : 0;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.getAttribute('data-testid') === 'object-label' ? LABEL.height : 0;
    });
    const rect = canvasRect({ viewportWidth: 1280, viewportHeight: 720, headerHeight: HEADER_HEIGHT, placement: 'bottom-sheet', sheetHeight: 0 });
    const zoom = rect.width / ROOM_W;
    expect(Number.isInteger(zoom)).toBe(true);
    useGameStore.getState().hydrate();
    useUiStore.setState({ canvasLayout: { left: rect.x, top: rect.y, zoom, dpr: 1 } });
    const bedSpec = sceneSpec.objects.find((o) => o.id === 'bed')!;
    const b = spriteBounds(bedSpec.position, { x: 0, y: 0 }, bedSpec.scale, ROOM_OBJECT_SIZES['objects/bed']);
    const objectRect = { x: rect.x + b.x * zoom, y: rect.y + b.y * zoom, width: b.width * zoom, height: b.height * zoom };
    const placement = storyPanelPlacement(1280, 720);
    const panes = storyPanelRect({
      viewportWidth: 1280,
      viewportHeight: 720,
      headerHeight: HEADER_HEIGHT,
      placement: placement.kind,
      sheetHeight: placement.kind === 'bottom-sheet' ? placement.expandedHeight : 0,
    });
    const panel = panes.story;
    const expected = labelAnchor(
      objectRect,
      rect,
      { x: panel.x - rect.x, y: panel.y - rect.y, width: panel.width, height: panel.height },
      LABEL,
    );
    render(createElement(ObjectOverlay));
    act(() => {
      useGameStore.getState().setFocusedObject('bed');
    });
    const label = screen.getByTestId('object-label');
    expect(label.style.left).toBe(`${expected.x}px`);
    expect(label.style.top).toBe(`${expected.y}px`);
  });
});

describe('storyPanelRect', () => {
  it('storyPanelRect docked starts under the header', () => {
    const r = storyPanelRect({ viewportWidth: 1280, viewportHeight: 720, headerHeight: HEADER_HEIGHT, placement: 'docked', sheetHeight: 0 });
    // Side column: story on top of inventory/log, separated by PANE_GAP; total 720 - 56 = 664, story = floor((664 - 8) / 2) = 328.
    expect(r.story.y).toBe(HEADER_HEIGHT);
    expect(r.story.height).toBe(328);
  });

  it('storyPanelRect bottom-sheet sits at the bottom', () => {
    const r = storyPanelRect({ viewportWidth: 600, viewportHeight: 800, headerHeight: HEADER_HEIGHT, placement: 'bottom-sheet', sheetHeight: 300 });
    expect(r.story.y).toBe(500);
    expect(r.story.height).toBe(300);
  });
});
