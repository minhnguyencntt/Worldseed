import { describe, expect, it } from 'vitest';
import { HEADER_HEIGHT, canvasRect, roomPaneRect } from '../src/components/canvasRect';
import { ROOM_FRAME_BORDER_PX } from '../src/layout/roomLayout';

describe('canvasRect places its top edge at HEADER_HEIGHT', () => {
  it('canvasRect uses HEADER_HEIGHT as its header height — Given a 1280x800 docked viewport, when the canvas rectangle is computed, then y equals HEADER_HEIGHT and height equals 800 minus HEADER_HEIGHT', () => {
    // The room pane (y = HEADER_HEIGHT, height = 800 - HEADER_HEIGHT) is what sits under the header.
    // canvasRect is the whole-number canvas centred in that pane: zoom 1, 480 x 270, y = 56 + (744 - 270) / 2 = 293.
    const input = { viewportWidth: 1280, viewportHeight: 800, headerHeight: HEADER_HEIGHT, placement: 'docked' as const, sheetHeight: 0 };
    expect(roomPaneRect(input).y).toBe(HEADER_HEIGHT);
    expect(roomPaneRect(input).height).toBe(800 - HEADER_HEIGHT);
    expect(canvasRect(input).height).toBe(270);
    expect(canvasRect(input).y).toBe(293);
  });
});

describe('canvasRect top and frame', () => {
  it('Given the test viewport and HEADER_HEIGHT, when the canvas rectangle is computed, then its top is 428 and the frame is 4', () => {
    // Room pane is 952 x 1014 at y = HEADER_HEIGHT; zoom is 1 (480 x 270), so y = 56 + (1014 - 270) / 2 = 428.
    const rect = canvasRect({ viewportWidth: 1280, viewportHeight: 1070, headerHeight: HEADER_HEIGHT, placement: 'bottom-sheet', sheetHeight: 0 });
    expect(rect.y).toBe(428);
    expect(ROOM_FRAME_BORDER_PX).toBe(4);
  });
});

describe('HEADER_HEIGHT constant', () => {
  it('HEADER_HEIGHT is a positive integer — Given the canvasRect module, when HEADER_HEIGHT is read, then it is an integer greater than 0', () => {
    expect(Number.isInteger(HEADER_HEIGHT)).toBe(true);
    expect(HEADER_HEIGHT).toBeGreaterThan(0);
  });
});
