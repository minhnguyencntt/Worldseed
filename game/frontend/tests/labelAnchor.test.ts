import { describe, it, expect } from 'vitest';
import { labelAnchor } from '../src/ui-layout/labelAnchor';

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
