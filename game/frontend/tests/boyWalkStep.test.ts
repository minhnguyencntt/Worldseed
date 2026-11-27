import { expect, test } from 'vitest';
import * as boyWalk from '../src/phaser/boyWalk';
import { stepBoyWalkX, WALK_SPEED } from '../src/phaser/boyWalk';
import { stepTowards } from '../src/phaser/boyWalkController';

// Scenario: the boy walks at WALK_SPEED px per second and never passes his target.

test('Given the boy at x 0 walking to 1000, When one half second elapses, Then he moves WALK_SPEED times 0.5 px', () => {
  expect(stepBoyWalkX(0, 1000, 0.5)).toBe(WALK_SPEED * 0.5);
});

test('Given the boy is 10 px short of his target, When a full second elapses, Then he stops exactly on the target', () => {
  expect(stepBoyWalkX(0, 10, 1)).toBe(10);
});

test('Given the boy is 10 px past his target going left, When a full second elapses, Then he stops exactly on the target', () => {
  expect(stepBoyWalkX(50, 40, 1)).toBe(40);
});

test('Given the boy already stands on his target, When a step is taken, Then he stays on the target', () => {
  expect(stepBoyWalkX(40, 40, 1)).toBe(40);
});

test('Given the controller stepTowards, When called with the same arguments, Then it returns the stepBoyWalkX result', () => {
  expect(stepTowards(0, 1000, 0.5)).toBe(stepBoyWalkX(0, 1000, 0.5));
});

test('Given boyWalk.ts, When its exports are inspected, Then stepTowards is not exported', () => {
  expect('stepTowards' in boyWalk).toBe(false);
});
