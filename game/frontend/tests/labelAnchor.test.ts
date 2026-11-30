import { describe, it, expect } from 'vitest';
import { labelAnchor, rectsIntersect } from '../src/ui-layout/labelAnchor';
import { ROOM_OBJECT_SIZES, ROOM_W, spriteBounds } from '../src/layout/roomLayout';

const canvas = { x: 0, y: 0, width: 1280, height: 800 };
const label = { width: 80, height: 16 };

describe('labelAnchor above', () => {
  it('places the label 8px above the object', () => {
    expect(labelAnchor({ x: 100, y: 200, width: 40, height: 40 }, canvas, null, label)).toEqual({ x: 80, y: 176 });
  });

  it('clamps the label to the canvas top', () => {
    expect(labelAnchor({ x: 100, y: 4, width: 40, height: 40 }, canvas, null, label).y).toBe(0);
  });

  it('clamps the label to the canvas right edge', () => {
    expect(labelAnchor({ x: 1270, y: 200, width: 40, height: 40 }, canvas, null, label).x).toBe(1200);
  });
});

describe('labelAnchor panel', () => {
  const obj = { x: 100, y: 200, width: 40, height: 40 };
  const panelLabel = { width: 80, height: 16 };
  const panelCanvas = { x: 0, y: 0, width: 1280, height: 800 };
  it('moves the label below when it overlaps the panel', () => {
    expect(labelAnchor(obj, panelCanvas, { x: 0, y: 150, width: 1280, height: 650 }, panelLabel).y).toBe(248);
  });
  it('keeps the label above when the panel is clear', () => {
    expect(labelAnchor(obj, panelCanvas, { x: 0, y: 600, width: 1280, height: 200 }, panelLabel).y).toBe(176);
  });
  it('treats a touching panel edge as no intersection', () => {
    expect(labelAnchor(obj, panelCanvas, { x: 0, y: 192, width: 1280, height: 600 }, panelLabel).y).toBe(176);
  });
  it('clamps the below placement to the canvas', () => {
    const lowObj = { x: 100, y: 260, width: 40, height: 40 };
    expect(labelAnchor(lowObj, { x: 0, y: 0, width: 1280, height: 300 }, { x: 0, y: 150, width: 1280, height: 150 }, panelLabel).y).toBe(284);
  });
});

describe('rectsIntersect', () => {
  it('returns false for rectangles that only touch at an edge', () => {
    expect(rectsIntersect({ x: 0, y: 0, width: 10, height: 10 }, { x: 10, y: 0, width: 10, height: 10 })).toBe(false);
    expect(rectsIntersect({ x: 0, y: 0, width: 10, height: 10 }, { x: 0, y: 10, width: 10, height: 10 })).toBe(false);
  });
  it('returns true for overlapping rectangles', () => {
    expect(rectsIntersect({ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: 5, width: 10, height: 10 })).toBe(true);
  });
});
