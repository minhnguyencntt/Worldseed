import { expect, test } from 'vitest';
import * as boyWalk from '../src/phaser/boyWalk';

// The walk speed and arrival tolerance live only in boyWalk.ts; the deleted boyWalkController.ts is covered by boyWalkNoLegacyImports.test.ts.
test('boyWalk.ts exports one walk speed and arrival constant: WALK_SPEED is 60 and ARRIVAL_PX is 4', () => {
  expect(boyWalk.WALK_SPEED).toBe(60);
  expect(boyWalk.ARRIVAL_PX).toBe(4);
  expect('WALK_SPEED_PX_PER_S' in boyWalk).toBe(false);
});
