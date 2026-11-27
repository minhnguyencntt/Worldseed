import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WALK_SPEED, stepBoyWalkX } from '../src/phaser/boyWalk';

// Given the boy walk mover with a mocked clock, When the boy walks toward a target x,
// Then he moves at WALK_SPEED px per second and never passes the target.
describe('boyWalkMover: boy walks at WALK_SPEED toward the target x', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('WALK_SPEED is 60 px per second', () => {
    // Given the exported walk speed constant, When it is read, Then it is 60 px per second.
    expect(WALK_SPEED).toBe(60);
  });

  it('moves 60 px in one second from x 0 to target 300', () => {
    // Given the boy at x 0 walking to x 300, When one elapsed second is stepped,
    // Then x is 60.
    expect(stepBoyWalkX(0, 300, 1)).toBe(60);
  });

  it('advances on a mocked clock over sixty updates', () => {
    // Given a mocked clock, When sixty updates of 1/60 s run from x 0 toward 300,
    // feeding each returned x into the next update, Then x is 60 within 6 decimals.
    let x = 0;
    for (let i = 0; i < 60; i++) x = stepBoyWalkX(x, 300, 1 / 60);
    expect(x).toBeCloseTo(60, 6);
  });

  it('never overshoots the target', () => {
    // Given the boy at x 290 walking to x 300 with a full second elapsed,
    // When the step runs, Then x is clamped to 300 and not more.
    expect(stepBoyWalkX(290, 300, 1)).toBe(300);
  });
});
