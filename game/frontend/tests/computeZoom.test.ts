import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    AUTO: 0,
    Scale: { FIT: 3, CENTER_BOTH: 1 },
    Game: class {},
    Scene: class {},
  },
}));

import { computeZoom } from '../src/phaser/config';
import { computeZoom as canvasComputeZoom } from '../src/components/canvasRect';

describe('computeZoom returns a whole number', () => {
  it('Given a 960x540 rectangle, when computeZoom runs, then it returns 2', () => {
    expect(computeZoom({ width: 960, height: 540 })).toBe(2);
  });

  it('Given a 1000x600 rectangle, when computeZoom runs, then it returns 2', () => {
    expect(computeZoom({ width: 1000, height: 600 })).toBe(2);
  });

  it('Given a 400x200 rectangle below the native size, when computeZoom runs, then it returns 1', () => {
    expect(computeZoom({ width: 400, height: 200 })).toBe(1);
  });

  it('Given any rectangle, when both computeZoom functions run, then phaser config and canvasRect agree', () => {
    for (const r of [{ width: 960, height: 540 }, { width: 1000, height: 600 }, { width: 400, height: 200 }, { width: 1500, height: 300 }]) {
      expect(computeZoom(r)).toBe(canvasComputeZoom(r));
    }
  });
});
