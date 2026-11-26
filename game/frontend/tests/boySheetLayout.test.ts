import { describe, expect, it } from 'vitest';
import { BOY_SHEET_LAYOUT, BOY_SHEET_SOURCE } from '../src/art/boy';

describe('boy sheet layout', () => {
  it('BOY_SHEET_SOURCE lays out 13 frames', () => {
    // Given the combined character:boy-sheet source
    // When its frames are read
    // Then the sheet holds exactly 13 frames
    expect(BOY_SHEET_SOURCE.frames).toHaveLength(13);
  });

  it('walk-left, walk-right, idle and interact map to the ranges [0-3], [4-7], [8-9] and [10-12]', () => {
    // Given the layout of the combined sheet
    // When each pose's index range is read
    // Then the ranges follow the walk-left, walk-right, idle, interact order
    expect(BOY_SHEET_LAYOUT['walk-left']).toEqual([0, 1, 2, 3]);
    expect(BOY_SHEET_LAYOUT['walk-right']).toEqual([4, 5, 6, 7]);
    expect(BOY_SHEET_LAYOUT.idle).toEqual([8, 9]);
    expect(BOY_SHEET_LAYOUT.interact).toEqual([10, 11, 12]);
  });

  it('no frame index appears in more than one pose range', () => {
    // Given the four pose ranges
    // When all indices are flattened
    // Then no index repeats and together they cover 0 through 12
    const all = [
      ...BOY_SHEET_LAYOUT['walk-left'],
      ...BOY_SHEET_LAYOUT['walk-right'],
      ...BOY_SHEET_LAYOUT.idle,
      ...BOY_SHEET_LAYOUT.interact,
    ];
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });
});
