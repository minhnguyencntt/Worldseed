import { describe, expect, it } from 'vitest';
import { canvasRect, HEADER_HEIGHT, headerLayout } from '../src/components/canvasRect';

describe('canvasRect for docked and bottom-sheet placements', () => {
  it('new: canvasRect docked 1280x800 — Given a 1280x800 viewport with a 64px header and docked story panel, when the canvas rectangle is computed, then it is the 480x270 room centred in the room pane {x:0,y:64,width:952,height:736}', () => {
    // Room pane: x 0, y 64, 952 x 736 (1280 - 320 side column - 8 gap). Zoom 1, so x = (952 - 480) / 2 = 236, y = 64 + (736 - 270) / 2 = 297.
    expect(canvasRect({ viewportWidth: 1280, viewportHeight: 800, headerHeight: 64, placement: 'docked', sheetHeight: 0 })).toEqual({ x: 236, y: 297, width: 480, height: 270 });
  });

  it('new: canvasRect bottom-sheet 375x812 collapsed and expanded — Given a 375x812 viewport with a 64px header, when the sheet is collapsed (56px) and then expanded (365px), then the room pane shrinks from 692 to 383 and the canvas stays centred in it', () => {
    // Zoom is 1 (480 x 270), so the canvas is centred in the pane and its top follows the pane's height.
    // At 375 px the 480 px room is wider than the screen; this overflow is a design concern, not fixed here.
    expect(canvasRect({ viewportWidth: 375, viewportHeight: 812, headerHeight: 64, placement: 'bottom-sheet', sheetHeight: 56 })).toEqual({ x: -52.5, y: 275, width: 480, height: 270 });
    expect(canvasRect({ viewportWidth: 375, viewportHeight: 812, headerHeight: 64, placement: 'bottom-sheet', sheetHeight: 365 })).toEqual({ x: -52.5, y: 120.5, width: 480, height: 270 });
  });

  it('new: canvasRect never goes negative — Given a 375x40 viewport smaller than the header plus sheet, when the canvas rectangle is computed, then the room pane height is clamped to 0 and the canvas width and height are not negative', () => {
    const rect = canvasRect({ viewportWidth: 375, viewportHeight: 40, headerHeight: 64, placement: 'bottom-sheet', sheetHeight: 56 });
    expect(rect.width).toBeGreaterThanOrEqual(0);
    expect(rect.height).toBeGreaterThanOrEqual(0);
  });
});

describe('header layout fits 375 px', () => {
  it('HEADER_HEIGHT is 56', () => {
    expect(HEADER_HEIGHT).toBe(56);
  });

  it('headerLayout(375).titleMaxWidth is 203 (Given a 375 px viewport, then the title chip gets 203 px)', () => {
    expect(headerLayout(375).titleMaxWidth).toBe(203);
  });

  it('headerLayout(360).titleMaxWidth is 188 (Given a 360 px viewport, then the title chip gets 188 px)', () => {
    expect(headerLayout(360).titleMaxWidth).toBe(188);
  });

  it('headerLayout(768) and headerLayout(1440) have a null titleMaxWidth (Given tablet and desktop widths, then the title is not capped)', () => {
    expect(headerLayout(768).titleMaxWidth).toBeNull();
    expect(headerLayout(1440).titleMaxWidth).toBeNull();
  });
});
