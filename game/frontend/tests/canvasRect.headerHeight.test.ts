import { describe, expect, it } from 'vitest';
import { HEADER_HEIGHT, canvasRect } from '../src/components/canvasRect';

describe('canvasRect places its top edge at HEADER_HEIGHT', () => {
  it('canvasRect uses HEADER_HEIGHT as its header height — Given a 1280x800 docked viewport, when the canvas rectangle is computed, then y equals HEADER_HEIGHT and height equals 800 minus HEADER_HEIGHT', () => {
    const rect = canvasRect({ viewportWidth: 1280, viewportHeight: 800, headerHeight: HEADER_HEIGHT, placement: 'docked', sheetHeight: 0 });
    expect(rect.y).toBe(HEADER_HEIGHT);
    expect(rect.height).toBe(800 - HEADER_HEIGHT);
  });
});

describe('HEADER_HEIGHT constant', () => {
  it('HEADER_HEIGHT is a positive integer — Given the canvasRect module, when HEADER_HEIGHT is read, then it is an integer greater than 0', () => {
    expect(Number.isInteger(HEADER_HEIGHT)).toBe(true);
    expect(HEADER_HEIGHT).toBeGreaterThan(0);
  });
});
