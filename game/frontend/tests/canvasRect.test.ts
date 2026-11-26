import { describe, expect, it } from 'vitest';
import { canvasRect } from '../src/components/canvasRect';

describe('canvasRect for docked and bottom-sheet placements', () => {
  it('new: canvasRect docked 1280x800 — Given a 1280x800 viewport with a 64px header and docked story panel, when the canvas rectangle is computed, then it is {x:0,y:64,width:960,height:736}', () => {
    expect(canvasRect({ viewportWidth: 1280, viewportHeight: 800, headerHeight: 64, placement: 'docked', sheetHeight: 0 })).toEqual({ x: 0, y: 64, width: 960, height: 736 });
  });

  it('new: canvasRect bottom-sheet 375x812 collapsed and expanded — Given a 375x812 viewport with a 64px header, when the sheet is collapsed (56px) and then expanded (365px), then the canvas height shrinks from 692 to 383', () => {
    expect(canvasRect({ viewportWidth: 375, viewportHeight: 812, headerHeight: 64, placement: 'bottom-sheet', sheetHeight: 56 })).toEqual({ x: 0, y: 64, width: 375, height: 692 });
    expect(canvasRect({ viewportWidth: 375, viewportHeight: 812, headerHeight: 64, placement: 'bottom-sheet', sheetHeight: 365 })).toEqual({ x: 0, y: 64, width: 375, height: 383 });
  });

  it('new: canvasRect clamps to zero — Given a 375x40 viewport smaller than the header plus sheet, when the canvas rectangle is computed, then width is 375 and height is clamped to 0, never negative', () => {
    const rect = canvasRect({ viewportWidth: 375, viewportHeight: 40, headerHeight: 64, placement: 'bottom-sheet', sheetHeight: 56 });
    expect(rect.width).toBe(375);
    expect(rect.height).toBe(0);
  });
});
