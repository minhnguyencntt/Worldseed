import { describe, expect, it } from 'vitest';
import { canvasRect, storyPanelRect, type CanvasRectInput, type Rect } from '../src/components/canvasRect';

// Open-interval intersection: rectangles that only share an edge do not overlap.
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const HEADER_HEIGHT = 64;
const headerRect = (viewportWidth: number): Rect => ({ x: 0, y: 0, width: viewportWidth, height: HEADER_HEIGHT });

describe('header, canvas and story panel tiling', () => {
  it('tiling 1280x800 docked — Given a 1280x800 viewport with a 64px header and a docked story panel, when the three rectangles are computed, then the panel is {x:960,y:64,width:320,height:736}, the canvas and panel tops meet the header bottom, and the areas sum to the viewport area', () => {
    const input: CanvasRectInput = { viewportWidth: 1280, viewportHeight: 800, headerHeight: HEADER_HEIGHT, placement: 'docked', sheetHeight: 0 };
    const h = headerRect(1280);
    const c = canvasRect(input);
    const p = storyPanelRect(input);

    expect(p).toEqual({ x: 960, y: 64, width: 320, height: 736 });
    expect(c.y).toBe(h.y + h.height);
    expect(p.y).toBe(h.y + h.height);
    expect(h.width * h.height + c.width * c.height + p.width * p.height).toBe(1280 * 800);
  });

  it('tiling 375x812 bottom-sheet — Given a 375x812 viewport with a 64px header and a bottom sheet, when the sheet is collapsed (56px) and then expanded (365px), then the canvas bottom meets the panel top, the panel height equals the sheet height, and the areas sum to the viewport area', () => {
    for (const sheetHeight of [56, 365]) {
      const input: CanvasRectInput = { viewportWidth: 375, viewportHeight: 812, headerHeight: HEADER_HEIGHT, placement: 'bottom-sheet', sheetHeight };
      const c = canvasRect(input);
      const p = storyPanelRect(input);

      expect(c.y + c.height).toBe(p.y);
      expect(p.height).toBe(sheetHeight);
      expect(HEADER_HEIGHT * 375 + c.width * c.height + p.width * p.height).toBe(375 * 812);
    }
  });

  it('no pairwise overlap — Given the four layout cases (docked 1280x800, bottom-sheet 375x812 collapsed and expanded), when the header, canvas and story panel rectangles are compared pairwise, then no pair shares any interior area', () => {
    const cases: CanvasRectInput[] = [
      { viewportWidth: 1280, viewportHeight: 800, headerHeight: HEADER_HEIGHT, placement: 'docked', sheetHeight: 0 },
      { viewportWidth: 375, viewportHeight: 812, headerHeight: HEADER_HEIGHT, placement: 'bottom-sheet', sheetHeight: 56 },
      { viewportWidth: 375, viewportHeight: 812, headerHeight: HEADER_HEIGHT, placement: 'bottom-sheet', sheetHeight: 365 },
    ];
    for (const input of cases) {
      const rects = [headerRect(input.viewportWidth), canvasRect(input), storyPanelRect(input)];
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          expect(overlaps(rects[i], rects[j])).toBe(false);
        }
      }
    }
  });
});
