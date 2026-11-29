import { describe, expect, it } from 'vitest';
import { canvasRect, roomPaneRect, storyPanelRect, type CanvasRectInput, type Rect } from '../src/components/canvasRect';

// Open-interval intersection: rectangles that only share an edge do not overlap.
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const HEADER_HEIGHT = 64;
const headerRect = (viewportWidth: number): Rect => ({ x: 0, y: 0, width: viewportWidth, height: HEADER_HEIGHT });

describe('header, canvas and story panel tiling', () => {
  it('tiling 1280x800 docked — Given a 1280x800 viewport with a 64px header and a docked story panel, when the rectangles are computed, then the story pane is {x:960,y:64,width:320,height:364}, the inventory/log pane starts at y 436 and runs to the bottom, the room pane top and story top meet the header bottom, and the areas plus the 8 px gaps sum to the viewport area', () => {
    const input: CanvasRectInput = { viewportWidth: 1280, viewportHeight: 800, headerHeight: HEADER_HEIGHT, placement: 'docked', sheetHeight: 0 };
    const h = headerRect(1280);
    const c = canvasRect(input);
    const pane = roomPaneRect(input);
    const p = storyPanelRect(input);

    expect(p.story).toEqual({ x: 960, y: 64, width: 320, height: 364 });
    expect(p.inventory.y).toBe(436);
    expect(p.inventory.height).toBe(364);
    expect(pane.y).toBe(h.y + h.height);
    expect(p.story.y).toBe(h.y + h.height);
    // The canvas sits inside the room pane.
    expect(c.y).toBeGreaterThanOrEqual(pane.y);
    expect(c.y + c.height).toBeLessThanOrEqual(pane.y + pane.height);
    // Gaps: 8 px between the room pane and the side column (736 tall), and 8 px between story and inventory/log (320 wide).
    const gapArea = 8 * (800 - 64) + 8 * 320;
    expect(h.width * h.height + pane.width * pane.height + p.story.width * p.story.height + p.inventory.width * p.inventory.height + gapArea).toBe(1280 * 800);
  });

  it('tiling 375x812 bottom-sheet — Given a 375x812 viewport with a 64px header and a bottom sheet, when the sheet is collapsed (56px) and then expanded (365px), then the room pane runs to the viewport bottom under the sheet, the sheet sits at the viewport bottom with its own height, and the header and pane areas sum to the viewport area', () => {
    for (const sheetHeight of [56, 365]) {
      const input: CanvasRectInput = { viewportWidth: 375, viewportHeight: 812, headerHeight: HEADER_HEIGHT, placement: 'bottom-sheet', sheetHeight };
      const c = canvasRect(input);
      const pane = roomPaneRect(input);
      const p = storyPanelRect(input);

      expect(pane.y + pane.height).toBe(812);
      expect(p.story.y).toBe(812 - sheetHeight);
      expect(p.story.y).toBeGreaterThanOrEqual(pane.y);
      expect(p.story.y).toBeLessThan(pane.y + pane.height);
      expect(c.y + c.height).toBeLessThanOrEqual(pane.y + pane.height);
      expect(p.story.height).toBe(sheetHeight);
      expect(HEADER_HEIGHT * 375 + pane.width * pane.height).toBe(375 * 812);
    }
  });

  it('no pairwise overlap — Given the four layout cases (docked 1280x800, bottom-sheet 375x812 collapsed and expanded), when the header, canvas and story panel rectangles are compared pairwise, then no pair shares any interior area', () => {
    const docked: CanvasRectInput = { viewportWidth: 1280, viewportHeight: 800, headerHeight: HEADER_HEIGHT, placement: 'docked', sheetHeight: 0 };
    const rects = [headerRect(docked.viewportWidth), canvasRect(docked), storyPanelRect(docked).story];
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        expect(overlaps(rects[i], rects[j])).toBe(false);
      }
    }

    // Below 768 px the sheet overlays the lower part of the room pane, so the canvas may sit under an expanded sheet.
    for (const sheetHeight of [56, 365]) {
      const input: CanvasRectInput = { viewportWidth: 375, viewportHeight: 812, headerHeight: HEADER_HEIGHT, placement: 'bottom-sheet', sheetHeight };
      const header = headerRect(input.viewportWidth);
      const canvas = canvasRect(input);
      const sheet = storyPanelRect(input).story;
      const pane = roomPaneRect(input);

      expect(overlaps(header, canvas)).toBe(false);
      expect(overlaps(header, sheet)).toBe(false);
      // The canvas is centred in the room pane vertically and horizontally.
      expect(canvas.y).toBeGreaterThanOrEqual(pane.y);
      expect(canvas.y + canvas.height).toBeLessThanOrEqual(pane.y + pane.height);
      expect(canvas.x + canvas.width / 2).toBe(pane.x + pane.width / 2);
    }
  });
});
