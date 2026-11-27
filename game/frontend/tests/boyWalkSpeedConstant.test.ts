import { describe, expect, it } from 'vitest';
import { WALK_SPEED_PX_PER_S, ARRIVAL_PX } from '../src/phaser/boyWalk';
import * as walkModule from '../src/phaser/boyWalk';

// Unit test for UNIT-500 (REQ-245): boyWalk.ts is the only module that defines the walk speed and arrival tolerance,
// and the removed controller exports are no longer keys of the module.
describe('boyWalk.ts walk constants and removed exports', () => {
  it('WALK_SPEED_PX_PER_S is 60 px/s and ARRIVAL_PX is 4 px, exported only by boyWalk.ts', () => {
    // Given the exports of boyWalk.ts, When WALK_SPEED_PX_PER_S and ARRIVAL_PX are read,
    // Then the speed is 60 px per second and the arrival tolerance is 4 px.
    expect(WALK_SPEED_PX_PER_S).toBe(60);
    expect(ARRIVAL_PX).toBe(4);
    // Given the exports of boyWalk.ts, When the removed controller names are looked up,
    // Then neither createBoyWalkController nor stepTowards is exported.
    expect('createBoyWalkController' in walkModule).toBe(false);
    expect('stepTowards' in walkModule).toBe(false);
  });
});
