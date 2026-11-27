import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoyWalkDeps, BoyWalkScene } from '../src/phaser/boyWalk';
import type { SceneObject } from '@game/entities/SceneObject';

// Phaser is mocked: boyWalk.ts only type-imports it, so the mock keeps any runtime import inert.
vi.mock('phaser', () => ({ default: { Scene: class {} } }));

// performObjectAction is the external action dispatcher: mocked as a spy so the test only observes the calls.
vi.mock('../src/runtime/objectActions', () => ({ performObjectAction: vi.fn() }));

import { performObjectAction } from '../src/runtime/objectActions';
import { arrivalActionRan, createBoyWalkController, startBoyWalk } from '../src/phaser/boyWalk';

// One update every 500 ms: the boy moves 30 px per update at 60 px per second, so the walk from x 40 to x 120
// goes 40 -> 70 -> 100 -> 120. Arrival (within 4 px) is first reported on the update that lands on x 120.
const TICK_MS = 500;

beforeEach(() => {
  vi.mocked(performObjectAction).mockClear();
});

// A fake boy whose walkTo drives the same update helper as the controller tests: createBoyWalkController.update(x, dt).
function makeBoy(startX: number) {
  const state: { arrive: (() => void) | null; tick: ((dtMs: number) => void) | null } = { arrive: null, tick: null };
  const boy: BoyWalkDeps & { x: number } = {
    x: startX,
    facing: 'right',
    walkTo(toX: number, onArrive: () => void) {
      const controller = createBoyWalkController(boy.x, onArrive);
      controller.setTarget(toX);
      state.arrive = onArrive;
      state.tick = (dtMs) => {
        boy.x = controller.update(dtMs);
      };
    },
  };
  return { boy, state };
}

describe('performObjectAction runs once after the walk arrives at walkTargetX', () => {
  it('calls performObjectAction zero times before the boy reaches x 120 and once when he arrives, then not again on an extra update', () => {
    // Scenario: Given the boy at x 40 and a bed whose walkTargetX is 120,
    // When the walk runs, Then performObjectAction has 0 calls before the last update,
    // And 1 call after the boy arrives, and still 1 call after one extra update.
    const { boy, state } = makeBoy(40);
    const scene = { boy, session: { seq: 0 } } as unknown as BoyWalkScene;
    const bed = { spec: { id: 'bed', position: { x: 120 }, actions: [{ id: 'sit' }] } } as unknown as SceneObject;
    const onArrive = vi.fn();

    startBoyWalk(scene, bed, onArrive);
    expect(state.tick).not.toBeNull();
    const tick = state.tick as (dtMs: number) => void;

    tick(TICK_MS); // x 70
    tick(TICK_MS); // x 100
    expect(boy.x).toBe(100);
    expect(performObjectAction).toHaveBeenCalledTimes(0);

    tick(TICK_MS); // x 120: arrival
    expect(boy.x).toBe(120);
    expect(performObjectAction).toHaveBeenCalledTimes(1);
    expect(vi.mocked(performObjectAction).mock.calls[0]).toEqual(['bed', 'sit']);
    expect(onArrive).toHaveBeenCalledTimes(1);

    tick(TICK_MS); // extra update after arrival
    expect(performObjectAction).toHaveBeenCalledTimes(1);
  });

  it('does not call performObjectAction again when the same arrival is reported a second time', () => {
    // Scenario: Given a walk that has already arrived at x 120,
    // When the arrival callback is reported again, Then performObjectAction is still called once.
    const { boy, state } = makeBoy(40);
    const scene = { boy, session: { seq: 0 } } as unknown as BoyWalkScene;
    const bed = { spec: { id: 'bed', position: { x: 120 }, actions: [{ id: 'sit' }] } } as unknown as SceneObject;

    startBoyWalk(scene, bed, vi.fn());
    const tick = state.tick as (dtMs: number) => void;
    tick(TICK_MS);
    tick(TICK_MS);
    tick(TICK_MS);
    expect(performObjectAction).toHaveBeenCalledTimes(1);

    (state.arrive as () => void)();
    expect(performObjectAction).toHaveBeenCalledTimes(1);
  });
});

describe('arrivalActionRan is exported from boyWalk', () => {
  it('exports arrivalActionRan as a defined function', () => {
    // Scenario: Given the boyWalk module, When arrivalActionRan is imported, Then it is defined.
    expect(arrivalActionRan).toBeDefined();
    expect(typeof arrivalActionRan).toBe('function');
  });
});
