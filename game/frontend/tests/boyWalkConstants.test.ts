import { describe, it, expect } from 'vitest';
import * as walk from '../src/phaser/boyWalk';

describe('boyWalk constants', () => {
  it('exports WALK_SPEED_PX_PER_S as 60 px per second', () => {
    // Given boyWalk.ts, When WALK_SPEED_PX_PER_S is read, Then it is 60.
    expect(walk.WALK_SPEED_PX_PER_S).toBe(60);
  });

  it('exports ARRIVAL_PX as 4 px', () => {
    // Given boyWalk.ts, When ARRIVAL_PX is read, Then it is 4.
    expect(walk.ARRIVAL_PX).toBe(4);
  });

  it('does not export the removed WALK_SPEED alias', () => {
    // Given boyWalk.ts, When its exports are read, Then the alias WALK_SPEED is absent.
    expect('WALK_SPEED' in walk).toBe(false);
  });
});
