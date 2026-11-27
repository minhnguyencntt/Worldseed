import { expect, test } from 'vitest';
import { stepBoyWalkX, WALK_SPEED_PX_PER_S } from '../src/phaser/boyWalk';

// Scenario: the boy walks at WALK_SPEED_PX_PER_S px per second and never passes his target.

test('Given the boy at x 0 walking to 1000, When one second elapses, Then he moves exactly WALK_SPEED_PX_PER_S px', () => {
  expect(stepBoyWalkX(0, 1000, 1)).toBe(WALK_SPEED_PX_PER_S);
});

test('Given the boy at x 0 walking to 1000, When one half second elapses, Then he moves WALK_SPEED_PX_PER_S times 0.5 px', () => {
  expect(stepBoyWalkX(0, 1000, 0.5)).toBe(WALK_SPEED_PX_PER_S * 0.5);
});

test('Given the boy at x 0 walking to 10, When one second elapses, Then he stops exactly on the target 10', () => {
  expect(stepBoyWalkX(0, 10, 1)).toBe(10);
});

test('Given the boy at x 50 walking left to 40, When one second elapses, Then he stops exactly on the target 40', () => {
  expect(stepBoyWalkX(50, 40, 1)).toBe(40);
});

test('Given the boy already stands on his target 40, When a step is taken, Then he stays on the target 40', () => {
  expect(stepBoyWalkX(40, 40, 1)).toBe(40);
});
