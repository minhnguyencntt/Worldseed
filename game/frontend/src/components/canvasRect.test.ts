import { describe, expect, it } from 'vitest';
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
