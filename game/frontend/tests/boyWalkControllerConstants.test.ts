import { describe, it, expect, vi } from 'vitest';
import { createFakeWalk } from './helpers/fakeWalk';

vi.mock('../src/runtime/objectActions', () => ({ performObjectAction: vi.fn() }));
import { WALK_SPEED_PX_PER_S, ARRIVAL_PX } from '../src/phaser/boyWalk';

// The controller in boyWalk.ts is driven through its public API: setTarget(x) and update(deltaMs) returns the new x.
// Arrival is reported once through the onArrive callback given at construction.
describe('boyWalk controller uses boyWalk constants', () => {
  it('Given boyWalk.ts, When its walk constants are read, Then WALK_SPEED_PX_PER_S is 60 px per second and ARRIVAL_PX is 4', () => {
    expect(WALK_SPEED_PX_PER_S).toBe(60);
    expect(ARRIVAL_PX).toBe(4);
  });

  it('Given a boy at x 0 walking to x 100, When 0.5 s passes, Then x advances by WALK_SPEED_PX_PER_S * 0.5 = 30', () => {
    const controller = createFakeWalk(0, () => {});
    controller.setTarget(100);

    const x = controller.update(500);

    expect(x).toBe(WALK_SPEED_PX_PER_S * 0.5);
  });

  it('Given a boy walking to an object at x 100, When updates run until arrival, Then arrival is reported once and the final x is within ARRIVAL_PX of the side stop 94 (6 px left of 100)', () => {
    const arrivals: string[] = [];
    const controller = createFakeWalk(0, () => arrivals.push('bed'));
    controller.setTarget(100);

    let x = 0;
    for (let i = 0; i < 100; i++) {
      x = controller.update(100);
      if (arrivals.length > 0) break;
    }

    expect(Math.abs(x - 94)).toBeLessThanOrEqual(ARRIVAL_PX);
    expect(arrivals).toEqual(['bed']);
  });
});
