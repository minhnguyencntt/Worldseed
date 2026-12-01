import { describe, expect, it } from 'vitest';
import { tapToWorld, type TapPointer } from './tapToWorld';
import type { Room } from './types';

const room: Room = { id: 'r', name: 'R', width: 320, height: 180, objects: [], blocked: [] };

// Phaser fills worldX/worldY from camera scroll, zoom and canvas scaling for any input type.
// Raw event fields differ wildly between mouse and touch and must be ignored.
function mousePointer(worldX: number, worldY: number): TapPointer {
  return {
    worldX,
    worldY,
    event: { type: 'mousedown', clientX: 999, clientY: 999, offsetX: 1, offsetY: 1 },
  } as unknown as TapPointer;
}
function touchPointer(worldX: number, worldY: number): TapPointer {
  return {
    worldX,
    worldY,
    event: { type: 'touchstart', touches: [{ clientX: -50, clientY: 7 }], changedTouches: [] },
  } as unknown as TapPointer;
}

describe('tapToWorld', () => {
  it('maps mouse and touch at the same point to the same room point', () => {
    const m = tapToWorld(mousePointer(120, 90), room);
    const t = tapToWorld(touchPointer(120, 90), room);
    expect(m).toEqual({ x: 120, y: 90 });
    expect(t).toEqual(m);
  });

  it('uses worldX/worldY, so a scrolled or zoomed camera is already accounted for', () => {
    // e.g. zoom 2 with scroll (40, 20): screen (100, 60) -> world (90, 50) as computed by Phaser.
    expect(tapToWorld(mousePointer(90, 50), room)).toEqual({ x: 90, y: 50 });
    expect(tapToWorld(touchPointer(90, 50), room)).toEqual({ x: 90, y: 50 });
  });

  it('works without any DOM event', () => {
    expect(tapToWorld({ worldX: 10, worldY: 20 } as TapPointer, room)).toEqual({ x: 10, y: 20 });
  });

  it('accepts points on the room edges', () => {
    expect(tapToWorld(mousePointer(0, 0), room)).toEqual({ x: 0, y: 0 });
    expect(tapToWorld(mousePointer(320, 180), room)).toEqual({ x: 320, y: 180 });
  });

  it('ignores taps outside the room', () => {
    expect(tapToWorld(mousePointer(-1, 50), room)).toBeNull();
    expect(tapToWorld(mousePointer(50, -1), room)).toBeNull();
    expect(tapToWorld(touchPointer(321, 50), room)).toBeNull();
    expect(tapToWorld(touchPointer(50, 181), room)).toBeNull();
  });

  it('ignores non-finite coordinates', () => {
    expect(tapToWorld(mousePointer(NaN, 10), room)).toBeNull();
    expect(tapToWorld(mousePointer(10, Infinity), room)).toBeNull();
  });
});
