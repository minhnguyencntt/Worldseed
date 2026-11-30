import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    AUTO: 0,
    Scale: { FIT: 3, CENTER_BOTH: 1 },
    Game: class {},
    Scene: class {},
  },
}));

import { buildGameConfig } from '../src/phaser/config';

describe('room camera', () => {
  it('buildGameConfig uses pixelArt and roundPixels', () => {
    const parent = {} as HTMLElement;
    const config = buildGameConfig(parent, []);
    expect(config.render?.pixelArt).toBe(true);
    expect(config.render?.roundPixels).toBe(true);
  });
});
