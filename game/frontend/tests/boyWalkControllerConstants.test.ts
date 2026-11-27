import { describe, it, expect } from 'vitest';
import { createBoyWalkController } from '../src/phaser/boyWalkController';
import { WALK_SPEED, ARRIVAL_PX } from '../src/phaser/boyWalk';

// The controller is driven through its public API only: setTarget(id, x) and update(boyX, deltaMs).
// Arrival is reported through update()'s arrivedId field, so there is no separate onArrive callback to mock.
describe('boyWalkController uses boyWalk constants', () => {
  it('Given a boy at x 0 walking to x 100, When 0.5 s passes, Then x advances by WALK_SPEED * 0.5 = 30', () => {
    const controller = createBoyWalkController();
    controller.setTarget('bed', 100);

    const { x } = controller.update(0, 500);

    expect(x).toBe(WALK_SPEED * 0.5);
  });

  it('Given a boy walking to x 100, When updates run until arrival, Then arrival is reported once and the final x is within ARRIVAL_PX of 100', () => {
    const controller = createBoyWalkController();
    controller.setTarget('bed', 100);

    let x = 0;
    const arrivals: string[] = [];
    for (let i = 0; i < 100; i++) {
      const result = controller.update(x, 100);
      x = result.x;
      if (result.arrivedId !== null) arrivals.push(result.arrivedId);
      if (arrivals.length > 0) break;
    }

    expect(Math.abs(x - 100)).toBeLessThanOrEqual(ARRIVAL_PX);
    expect(arrivals).toEqual(['bed']);
  });
});
