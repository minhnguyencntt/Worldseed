import { describe, it, expect } from 'vitest';
import { ARRIVE_DISTANCE_PX, chooseWalkAnimation } from '../src/phaser/boyWalk';

describe('boyWalk chooseWalkAnimation arrival threshold', () => {
  it('boyWalk arrival: ARRIVE_DISTANCE_PX is 4', () => {
    // Given the boyWalk module, When ARRIVE_DISTANCE_PX is read, Then it is 4 pixels.
    expect(ARRIVE_DISTANCE_PX).toBe(4);
  });

  it('boyWalk walk-right: walks right facing right only when the target is more than 4 px to the right', () => {
    // Given the boy at x 100 facing left,
    // When the target is 5 px to the right, Then the boy walks right facing right,
    // and When the target is 4 px to the right, Then the boy is idle keeping facing left.
    expect(chooseWalkAnimation(100, 105, 'left')).toEqual({ animation: 'walk-right', facing: 'right' });
    expect(chooseWalkAnimation(100, 104, 'left')).toEqual({ animation: 'idle', facing: 'left' });
  });

  it('boyWalk walk-left: walks left facing left only when the target is more than 4 px to the left', () => {
    // Given the boy at x 100 facing right,
    // When the target is 5 px to the left, Then the boy walks left facing left,
    // and When the target is 4 px to the left, Then the boy is idle keeping facing right.
    expect(chooseWalkAnimation(100, 95, 'right')).toEqual({ animation: 'walk-left', facing: 'left' });
    expect(chooseWalkAnimation(100, 96, 'right')).toEqual({ animation: 'idle', facing: 'right' });
  });

  it('boyWalk purity: gives the same output for the same inputs', () => {
    // Given the same boy x, target x and facing, When chooseWalkAnimation is called twice,
    // Then both results are equal and walk right facing right.
    const first = chooseWalkAnimation(100, 130, 'left');
    const second = chooseWalkAnimation(100, 130, 'left');
    expect(first).toEqual(second);
    expect(first).toEqual({ animation: 'walk-right', facing: 'right' });
  });
});
