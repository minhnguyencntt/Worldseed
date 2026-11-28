import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoyWalkDeps, BoyWalkScene } from '../src/phaser/boyWalk';
import type { SceneObject } from '@game/entities/SceneObject';

// Phaser is mocked: boyWalk.ts only type-imports it, so the mock keeps any runtime import inert.
vi.mock('phaser', () => ({ default: { Scene: class {} } }));

// performObjectAction is the external action dispatcher: mocked as a spy so the test only observes the calls.
vi.mock('../src/runtime/objectActions', () => ({ performObjectAction: vi.fn() }));

import { performObjectAction } from '../src/runtime/objectActions';
import { ARRIVAL_PX, advanceBoyWalk, arrivalActionRan, startBoyWalk } from '../src/phaser/boyWalk';

// One update every 500 ms: the boy moves 30 px per update at 60 px per second, so the walk from x 40 to x 120
// goes 40 -> 70 -> 100 -> 120. Arrival (within 4 px) is first reported on the update that lands on x 120.
const TICK_MS = 500;

beforeEach(() => {
  vi.mocked(performObjectAction).mockClear();
});

// A fake boy: walkTo stores the walk, and the test steps the real scene through advanceBoyWalk (the single mover).
function makeBoy(startX: number) {
  const state: { arrive: (() => void) | null; tick: ((dtMs: number) => void) | null } = { arrive: null, tick: null };
  const boy: BoyWalkDeps & { x: number } = {
    x: startX,
    facing: 'right',
    walkTo(_toX: number, onArrive: () => void) {
      state.arrive = onArrive;
      state.tick = (dtMs) => advanceBoyWalk(scene, dtMs / 1000);
    },
  };
  // The character layer records each clip request together with the boy's x at that moment.
  const clips: Array<{ clip: string; xAtPlay: number }> = [];
  const characters = {
    play: vi.fn((_target: string, name: string) => {
      clips.push({ clip: name, xAtPlay: boy.x });
    }),
  };
  const scene = { boy, session: { seq: 0 }, characters } as unknown as BoyWalkScene;
  return { boy, state, scene, clips };
}

describe('performObjectAction runs once after the walk arrives at walkTargetX', () => {
  it('calls performObjectAction zero times before the boy reaches x 120 and once when he arrives, then not again on an extra update', () => {
    // Scenario: Given the boy at x 40 and a bed whose walkTargetX is 120,
    // When the walk runs, Then performObjectAction has 0 calls before the last update,
    // And 1 call after the boy arrives, and still 1 call after one extra update.
    const { boy, state, scene, clips } = makeBoy(40);
    const bed = { spec: { id: 'bed', position: { x: 120 }, actions: [{ id: 'sit' }] } } as unknown as SceneObject;
    const onArrive = vi.fn();

    startBoyWalk(scene, bed, onArrive);
    // The walk clip is requested before the first boy.x write: the boy is still at x 40 when it plays.
    expect(clips[0]).toEqual({ clip: 'walk-right', xAtPlay: 40 });
    expect(boy.x).toBe(40);
    expect(state.tick).not.toBeNull();
    const tick = state.tick as (dtMs: number) => void;

    tick(TICK_MS); // x 70
    tick(TICK_MS); // x 100
    expect(boy.x).toBe(100);
    expect(performObjectAction).toHaveBeenCalledTimes(0);

    tick(TICK_MS); // x 120: arrival
    expect(boy.x).toBe(120);
    expect(Math.abs(boy.x - 120)).toBeLessThanOrEqual(ARRIVAL_PX);
    expect(performObjectAction).toHaveBeenCalledTimes(1);
    expect(vi.mocked(performObjectAction).mock.calls[0]).toEqual(['bed', 'sit']);
    expect(onArrive).toHaveBeenCalledTimes(1);

    tick(TICK_MS); // extra update after arrival
    expect(performObjectAction).toHaveBeenCalledTimes(1);
  });

  it('does not call performObjectAction again when the same arrival is reported a second time', () => {
    // Scenario: Given a walk that has already arrived at x 120,
    // When the arrival callback is reported again, Then performObjectAction is still called once.
    const { boy, state, scene } = makeBoy(40);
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
