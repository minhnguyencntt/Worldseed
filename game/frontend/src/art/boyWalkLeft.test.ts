// Scenario: walk-left frames are the column-reversed walk-right frames (REQ-146, UNIT-296).
import { describe, expect, it } from 'vitest';
import { boyFrame } from './boy';

describe('boyFrame walk-left (REQ-146)', () => {
  it('walk-left frame i is walk-right frame i mirrored: columns reversed for i in 0..3', () => {
    for (let i = 0; i < 4; i++) {
      const right = boyFrame('walk-right', i);
      const left = boyFrame('walk-left', i);
      expect(left).toEqual(right.map((row) => [...row].reverse()));
    }
  });

  it('walk-left grids are pairwise distinct when compared as full grids', () => {
    const keys = [0, 1, 2, 3].map((i) => JSON.stringify(boyFrame('walk-left', i)));
    expect(new Set(keys).size).toBe(4);
  });
});
