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

import { canvasRect, computeZoom, HEADER_HEIGHT } from './canvasRect';
import { ROOM_FRAME_BORDER_PX, ROOM_H, ROOM_W } from '../layout/roomLayout';
import { dockedSlots } from '../layout/storyPanelLayout';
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
    const slotW = 1280;
    const slotH = 720 - HEADER_HEIGHT;
    const innerW = slotW - 2 * ROOM_FRAME_BORDER_PX;
    const innerH = slotH - 2 * ROOM_FRAME_BORDER_PX;
    expect(rect.x - ROOM_FRAME_BORDER_PX).toBe((innerW - rect.width) / 2);
    expect(rect.y - HEADER_HEIGHT - ROOM_FRAME_BORDER_PX).toBe((innerH - rect.height) / 2);
    expect(rect.x).toBeGreaterThanOrEqual(ROOM_FRAME_BORDER_PX);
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
    const { room } = dockedSlots(1280, 720);
    expect(rect.x - room.x).toBe(ROOM_FRAME_BORDER_PX);
    expect(rect.y - room.y).toBe(ROOM_FRAME_BORDER_PX);
    expect(room.x + room.w - (rect.x + rect.width)).toBe(ROOM_FRAME_BORDER_PX);
    expect(room.y + room.h - (rect.y + rect.height)).toBe(ROOM_FRAME_BORDER_PX);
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
    const panel = storyPanelRect({
      viewportWidth: 1280,
      viewportHeight: 720,
      headerHeight: HEADER_HEIGHT,
      placement: placement.kind,
      sheetHeight: placement.kind === 'bottom-sheet' ? placement.expandedHeight : 0,
    });
    const expected = labelAnchor(objectRect, rect, { ...panel, x: panel.x - rect.x, y: panel.y - rect.y }, LABEL);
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
    expect(r.y).toBe(HEADER_HEIGHT);
    expect(r.height).toBe(720 - HEADER_HEIGHT);
  });

  it('storyPanelRect bottom-sheet sits at the bottom', () => {
    const r = storyPanelRect({ viewportWidth: 600, viewportHeight: 800, headerHeight: HEADER_HEIGHT, placement: 'bottom-sheet', sheetHeight: 300 });
    expect(r.y).toBe(500);
    expect(r.height).toBe(300);
  });
});
