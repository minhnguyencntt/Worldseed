import { describe, expect, it } from 'vitest';
import { canvasRect, computeZoom, HEADER_HEIGHT, headerLayout, roomPaneRect } from '../src/components/canvasRect';
import { ROOM_H, ROOM_W } from '../src/layout/roomLayout';

describe('canvasRect for docked and bottom-sheet placements', () => {
  it('new: canvasRect docked 1280x800 — Given a 1280x800 viewport with a 64px header and docked story panel, when the canvas rectangle is computed, then it is the 480x270 room centred in the room pane {x:0,y:64,width:952,height:736}', () => {
    // Room pane: x 0, y 64, 952 x 736 (1280 - 320 side column - 8 gap). Zoom 1, so x = (952 - 480) / 2 = 236, y = 64 + (736 - 270) / 2 = 297.
    expect(canvasRect({ viewportWidth: 1280, viewportHeight: 800, headerHeight: 64, placement: 'docked', sheetHeight: 0 })).toEqual({ x: 236, y: 297, width: 480, height: 270 });
  });

  it('new: canvasRect bottom-sheet 375x812 collapsed and expanded — Given a 375x812 viewport with a 64px header, when the sheet is collapsed (56px) and then expanded (365px), then the room pane fills to the viewport bottom (748 high) in both and the canvas stays centred in it', () => {
    // The room pane fills from the header to the viewport bottom whatever the sheet height: 375 x 748, zoom 1.
    // Below 768 px the canvas top sits directly at the header bottom (no gap): y = 64 (UNIT-045, was centred at 303).
    expect(canvasRect({ viewportWidth: 375, viewportHeight: 812, headerHeight: 64, placement: 'bottom-sheet', sheetHeight: 56 })).toEqual({ x: -52.5, y: 64, width: 480, height: 270 });
    expect(canvasRect({ viewportWidth: 375, viewportHeight: 812, headerHeight: 64, placement: 'bottom-sheet', sheetHeight: 365 })).toEqual({ x: -52.5, y: 64, width: 480, height: 270 });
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

describe('computeZoom and canvas size', () => {
  const at = (W: number, H: number) => ({
    viewportWidth: W,
    viewportHeight: H,
    headerHeight: HEADER_HEIGHT,
    placement: (W >= 768 ? 'docked' : 'bottom-sheet') as 'docked' | 'bottom-sheet',
    sheetHeight: W >= 768 ? 0 : 300,
  });

  it('computeZoom returns the largest integer scale that fits', () => {
    // Given the room pane at 375x812 (375x756) and 1440x900 (1072x844),
    // then the zoom is 1 (minimum) and 2, and canvas width and height are roomW*zoom and roomH*zoom.
    const mobilePane = roomPaneRect(at(375, 812));
    expect(computeZoom(mobilePane.width, mobilePane.height)).toBe(1);
    const mobile = canvasRect(at(375, 812));
    expect(mobile.width).toBe(ROOM_W * 1);
    expect(mobile.height).toBe(ROOM_H * 1);

    const deskPane = roomPaneRect(at(1440, 900));
    expect(deskPane).toEqual({ x: 0, y: HEADER_HEIGHT, width: 1072, height: 844 });
    expect(computeZoom(deskPane.width, deskPane.height)).toBe(2);
    const desk = canvasRect(at(1440, 900));
    expect(desk.width).toBe(ROOM_W * 2);
    expect(desk.height).toBe(ROOM_H * 2);

    expect(computeZoom(959, 10000)).toBe(1);
    expect(computeZoom(960, 540)).toBe(2);
    expect(computeZoom(1440, 809)).toBe(2);
    expect(computeZoom(1440, 810)).toBe(3);
    expect(computeZoom(10, 10)).toBe(1);
  });
});
