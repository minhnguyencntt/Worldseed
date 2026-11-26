import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    AUTO: 0,
    Scale: { FIT: 3, CENTER_BOTH: 1 },
    Game: class {},
    Scene: class {},
  },
}));

import { GAME_HEIGHT, GAME_WIDTH, computeZoom } from '../src/phaser/config';

describe('computeZoom takes a canvas rectangle and returns the min ratio', () => {
  it('Given a 1280x800 rectangle, when computeZoom runs, then it returns the smaller of the width and height ratios', () => {
    expect(computeZoom({ width: 1280, height: 800 })).toBe(Math.min(1280 / GAME_WIDTH, 800 / GAME_HEIGHT));
  });

  it('Given a 320x800 rectangle where the width ratio is smaller, when computeZoom runs, then it returns the width ratio', () => {
    expect(computeZoom({ width: 320, height: 800 })).toBe(Math.min(320 / GAME_WIDTH, 800 / GAME_HEIGHT));
    expect(computeZoom({ width: 320, height: 800 })).toBe(320 / GAME_WIDTH);
  });

  it('Given a 1280x200 rectangle where the height ratio is smaller, when computeZoom runs, then it returns the height ratio', () => {
    expect(computeZoom({ width: 1280, height: 200 })).toBe(Math.min(1280 / GAME_WIDTH, 200 / GAME_HEIGHT));
    expect(computeZoom({ width: 1280, height: 200 })).toBe(200 / GAME_HEIGHT);
  });
});
