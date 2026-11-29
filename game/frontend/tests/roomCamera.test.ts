import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    AUTO: 0,
    Scale: { FIT: 3, CENTER_BOTH: 1 },
    Game: class {},
    Scene: class {},
  },
}));

import { buildGameConfig, computeZoom } from '../src/phaser/config';

describe('room camera', () => {
  it('computeZoom is a whole number of at least 1', () => {
    const cases: Array<[number, number]> = [
      [1280, 720],
      [1000, 600],
      [479, 269],
      [1920, 1080],
    ];
    for (const [w, h] of cases) {
      const zoom = computeZoom({ width: w, height: h });
      expect(Number.isInteger(zoom)).toBe(true);
      expect(zoom).toBeGreaterThanOrEqual(1);
      expect(zoom).toBe(Math.max(1, Math.floor(Math.min(w / 480, h / 270))));
    }
    expect(computeZoom({ width: 1280, height: 720 })).toBe(2);
    expect(computeZoom({ width: 1000, height: 600 })).toBe(2);
  });

  it('buildGameConfig uses pixelArt and roundPixels', () => {
    const parent = {} as HTMLElement;
    const config = buildGameConfig(parent, [], 2);
    expect(config.render?.pixelArt).toBe(true);
    expect(config.render?.roundPixels).toBe(true);
  });
});
