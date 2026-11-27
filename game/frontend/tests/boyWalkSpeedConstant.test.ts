import { expect, test } from 'vitest';
import * as boyWalk from '../src/phaser/boyWalk';
import * as controller from '../src/phaser/boyWalkController';

test('boyWalk.ts exports one walk speed and arrival constant: WALK_SPEED is 60 and ARRIVAL_PX is 4', () => {
  expect(boyWalk.WALK_SPEED).toBe(60);
  expect(boyWalk.ARRIVAL_PX).toBe(4);
  expect('WALK_SPEED_PX_PER_S' in boyWalk).toBe(false);
});

test('boyWalkController.ts declares no speed or arrival constant of its own', () => {
  expect('WALK_SPEED_PX_PER_S' in controller).toBe(false);
  expect('ARRIVAL_PX' in controller).toBe(false);
});
