import { describe, it, expect, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: { AUTO: 'AUTO', Scale: { FIT: 'FIT', CENTER_BOTH: 'CENTER_BOTH' } },
}));

import { buildGameConfig, GAME_WIDTH, GAME_HEIGHT } from '../src/phaser/config';

describe('buildGameConfig scale', () => {
  it('Given createGame arguments, when buildGameConfig runs, then scale is FIT with CENTER_BOTH centring at the game size', () => {
    const parent = {} as HTMLElement;
    const config = buildGameConfig(parent, [], 2);

    expect(config.scale?.mode).toBe('FIT');
    expect(config.scale?.autoCenter).toBe('CENTER_BOTH');
    expect(config.scale?.width).toBe(GAME_WIDTH);
    expect(config.scale?.height).toBe(GAME_HEIGHT);
  });
});
