import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: { AUTO: 0, Scale: { FIT: 3, CENTER_BOTH: 1 }, Game: class {} },
}));

import { buildGameConfig } from './createGame';

describe('buildGameConfig', () => {
  it('buildGameConfig is pixel art', () => {
    const cfg = buildGameConfig(document.createElement('div'), [], 2);
    expect(cfg.render?.pixelArt).toBe(true);
    expect(cfg.render?.antialias).toBe(false);
    expect(cfg.render?.roundPixels).toBe(true);
  });
});
