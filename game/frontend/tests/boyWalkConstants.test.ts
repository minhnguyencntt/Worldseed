import { describe, it, expect } from 'vitest';
import * as walk from '../src/phaser/boyWalk';

describe('boyWalk constants', () => {
  it('exports WALK_SPEED as 60 px per second', () => {
    expect(walk.WALK_SPEED).toBe(60);
  });

  it('exports ARRIVAL_PX as 4 px', () => {
    expect(walk.ARRIVAL_PX).toBe(4);
  });

  it('does not export the duplicate WALK_SPEED_PX_PER_S', () => {
    expect('WALK_SPEED_PX_PER_S' in walk).toBe(false);
  });
});
