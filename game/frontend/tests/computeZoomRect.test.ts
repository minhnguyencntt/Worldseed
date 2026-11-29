import { describe, it, expect, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: { AUTO: 'AUTO', Scale: { FIT: 'FIT', CENTER_BOTH: 'CENTER_BOTH' } },
}));

import { computeZoom, GAME_WIDTH, GAME_HEIGHT } from '../src/phaser/config';

describe('computeZoom canvas rectangle', () => {
  it('computeZoom returns the min ratio', () => {
    // Width ratio 2 and height ratio 3: width limits, result is 2.
    expect(computeZoom({ width: GAME_WIDTH * 2, height: GAME_HEIGHT * 3 })).toBe(2);
    // Width ratio 3 and height ratio 0.5: height limits, the whole-number rule floors to 0 and clamps to 1.
    expect(computeZoom({ width: GAME_WIDTH * 3, height: GAME_HEIGHT / 2 })).toBe(1);
    expect(computeZoom({ width: 960, height: 540 })).toBe(2);
  });
});
