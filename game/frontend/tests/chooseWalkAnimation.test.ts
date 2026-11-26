import { describe, it, expect, vi } from 'vitest';
// The decision must not touch Phaser: if it does, this mock throws and the file fails to load.
vi.mock('phaser', () => { throw new Error('phaser must not load'); });
// chooseWalkAnimation lives in boyWalk.ts (not characters.ts, which imports phaser).
import { chooseWalkAnimation, ARRIVE_DISTANCE_PX } from '../src/phaser/boyWalk';

describe('chooseWalkAnimation walk decision', () => {
  // Given the boy's x, the target x and the current facing,
  // When chooseWalkAnimation decides the walk,
  // Then it returns the same animation and facing for the same inputs (pure function).
  it('is pure', () => {
    expect(chooseWalkAnimation(100, 130, 'left')).toEqual(chooseWalkAnimation(100, 130, 'left'));
    expect(ARRIVE_DISTANCE_PX).toBe(4);
  });

  // Given the target is more than 4 px to the right of the boy,
  // When the walk is chosen,
  // Then the boy walks right and faces right.
  it('walks right beyond 4 px', () => {
    expect(chooseWalkAnimation(100, 105, 'left')).toEqual({ animation: 'walk-right', facing: 'right' });
  });

  // Given the target is more than 4 px to the left of the boy,
  // When the walk is chosen,
  // Then the boy walks left and faces left.
  it('walks left beyond 4 px', () => {
    expect(chooseWalkAnimation(105, 100, 'right')).toEqual({ animation: 'walk-left', facing: 'left' });
  });

  // Given the target is 4 px or less away,
  // When the walk is chosen,
  // Then the boy idles and keeps its current facing (at distance 0 and 4 px).
  it('idles and keeps facing at 4 px or less', () => {
    expect(chooseWalkAnimation(100, 104, 'left')).toEqual({ animation: 'idle', facing: 'left' });
    expect(chooseWalkAnimation(100, 96, 'right')).toEqual({ animation: 'idle', facing: 'right' });
    expect(chooseWalkAnimation(100, 100, 'left')).toEqual({ animation: 'idle', facing: 'left' });
  });
});
