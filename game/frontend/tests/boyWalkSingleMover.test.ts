import { describe, it, expect } from 'vitest';
import { stepBoyWalkX, WALK_SPEED, ARRIVAL_PX } from '../src/phaser/boyWalk';

// Given the single boy walk mover in boyWalk.ts, When it steps boy.x, Then it advances at WALK_SPEED and stops within ARRIVAL_PX.
describe('stepBoyWalkX (single mover in boyWalk.ts)', () => {
  it('advances boy.x by WALK_SPEED px per elapsed second toward the target', () => {
    // stepBoyWalkX takes elapsed seconds and applies WALK_SPEED internally: 1 s at 60 px/s moves 60 px.
    expect(WALK_SPEED).toBe(60);
    expect(stepBoyWalkX(0, 100, 1)).toBe(60);
  });

  it('stops at the target once the remaining distance fits in one step', () => {
    const x = stepBoyWalkX(98, 100, 1);
    expect(Math.abs(100 - x)).toBeLessThanOrEqual(ARRIVAL_PX);
    expect(x).toBe(100);
  });

  it('arrival tolerance is 4 px', () => {
    expect(ARRIVAL_PX).toBe(4);
  });
});
