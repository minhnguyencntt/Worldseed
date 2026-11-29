import { describe, expect, it } from 'vitest';
import { paneRects, roomScale } from '../src/layout/PaneLayout';
import { HEADER_HEIGHT } from '../src/components/canvasRect';

type R = { x: number; y: number; width: number; height: number };

function unionArea(rects: R[]): { bounds: R; sum: number } {
  const x0 = Math.min(...rects.map((r) => r.x));
  const y0 = Math.min(...rects.map((r) => r.y));
  const x1 = Math.max(...rects.map((r) => r.x + r.width));
  const y1 = Math.max(...rects.map((r) => r.y + r.height));
  return { bounds: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }, sum: rects.reduce((a, r) => a + r.width * r.height, 0) };
}

describe('PaneLayout rectangles', () => {
  it.each([[375, 812], [1440, 900]])('panes cover the area below the header with no empty band at %i x %i', (w, h) => {
    const rects = paneRects({ viewportWidth: w, viewportHeight: h, headerHeight: HEADER_HEIGHT });
    expect(rects.length).toBeGreaterThan(0);
    const { bounds, sum } = unionArea(rects);
    expect(bounds).toEqual({ x: 0, y: HEADER_HEIGHT, width: w, height: h - HEADER_HEIGHT });
    expect(sum).toBe(w * (h - HEADER_HEIGHT));
  });

  it.each([[375, 812], [1440, 900], [390, 844], [768, 1024]])('room scale is an integer of at least 1 at %i x %i', (w, h) => {
    const scale = roomScale(h - HEADER_HEIGHT);
    expect(Number.isInteger(scale)).toBe(true);
    expect(scale).toBeGreaterThanOrEqual(1);
    expect(w).toBeGreaterThan(0);
  });

  it('room scale is floor(availableHeight / 360) with a minimum of 1', () => {
    expect(roomScale(100)).toBe(1);
    expect(roomScale(719)).toBe(1);
    expect(roomScale(720)).toBe(2);
    expect(roomScale(844 - 56)).toBe(2);
  });
});
