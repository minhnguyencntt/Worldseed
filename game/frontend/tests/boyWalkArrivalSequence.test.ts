import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SceneObject } from '@game/entities/SceneObject';
import {
  advanceBoyWalk,
  playArrivalInteract,
  startBoyWalk,
  ARRIVAL_PX,
  type BoyWalkDeps,
  type BoyWalkScene,
} from '../src/phaser/boyWalk';
import type { Characters } from '../src/phaser/characters';
import { createStepper } from '../src/phaser/stepSounds';

// Phaser is mocked: boyWalk.ts only type-imports it, so the mock keeps any runtime import inert.
vi.mock('phaser', () => ({ default: { Scene: class {} } }));

// performObjectAction is the external action dispatcher: mocked so the test only observes the call order.
vi.mock('../src/runtime/objectActions', () => ({ performObjectAction: vi.fn() }));

import { performObjectAction } from '../src/runtime/objectActions';

// The fake clock steps the boy every 16 ms, the same tick the real scene update uses.
const TICK_MS = 16;
const MAX_STEPS = 10_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(performObjectAction).mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

// A fake boy scene. walkTo records every arrival callback it is given, and the most recent walk is the one stepped
// by the fake clock. The fake Characters logs interactThenIdle into the shared order log, and onArrive logs its own
// call before it plays the arrival interact, so the log shows the real arrival order.
function makeFakeWalkScene(startX: number) {
  const order: string[] = [];
  // The action dispatcher logs into the same order log, so the test sees action before onArrive.
  vi.mocked(performObjectAction).mockImplementation(() => {
    order.push('action');
    return [];
  });
  const boy: BoyWalkDeps & { x: number } = {
    x: startX,
    facing: 'right',
    walkTo(toX: number, onArrive: () => void) {
      // walkTo only records the walk; the test steps the real scene through advanceBoyWalk, so arrival runs from the mover.
      walks.push({ toX, onArrive, controller: { update: (dtMs: number) => { advanceBoyWalk(scene, dtMs / 1000); return boy.x; } } });
    },
  };
  const walks: Array<{ toX: number; onArrive: () => void; controller: { update(dtMs: number): number } }> = [];
  // The real interactThenIdle logs interact at once and starts idle only when the interact animation completes;
  // finishInteract stands in for that completion callback.
  let idleAfterInteract: (() => void) | null = null;
  const characters = {
    play: vi.fn(),
    interactThenIdle: vi.fn(() => {
      order.push('interact');
      idleAfterInteract = () => order.push('idle');
    }),
  } as unknown as Characters;
  const finishInteract = (): void => {
    idleAfterInteract?.();
    idleAfterInteract = null;
  };
  const scene = { boy, session: { seq: 0 }, characters, stepper: createStepper() } as unknown as BoyWalkScene;

  // Advances the fake clock one tick at a time until the most recent walk reports arrival (the boy is within ARRIVAL_PX).
  const runUntilArrival = (): void => {
    const latest = walks[walks.length - 1];
    for (let step = 0; step < MAX_STEPS; step++) {
      vi.advanceTimersByTime(TICK_MS);
      boy.x = latest.controller.update(TICK_MS);
      // Arrival is judged on the distance before each step and then snaps onto the target, so stop once the boy sits exactly on it.
      if (boy.x === latest.toX) return;
    }
    throw new Error('the boy never reached the target within the step limit');
  };

  return { scene, boy, walks, order, characters, runUntilArrival, finishInteract };
}

function targetAt(x: number): SceneObject {
  return { spec: { id: 'bed', position: { x }, actions: [{ id: 'sit' }] } } as unknown as SceneObject;
}

describe('boyWalkArrivalSequence: arrival runs action, onArrive, interact, then idle', () => {
  it('runs onArrive, then interact, then idle on arrival, with no object action', () => {
    // Given the boy at x 0 and a bed at x 100 with a fake Characters,
    // When the walk starts and the fake clock advances until the boy is within ARRIVAL_PX,
    // and the interact animation completes,
    // Then onArrive runs once, then interact, then idle, and no object action runs.
    const fake = makeFakeWalkScene(0);
    const onArrive = vi.fn(() => {
      fake.order.push('onArrive');
      playArrivalInteract(fake.characters);
    });

    startBoyWalk(fake.scene, targetAt(100), onArrive);
    fake.runUntilArrival();
    fake.finishInteract();

    expect(Math.abs(fake.boy.x - 100)).toBeLessThanOrEqual(ARRIVAL_PX);
    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(fake.characters.interactThenIdle).toHaveBeenCalledTimes(1);
    expect(fake.order).toEqual(['onArrive', 'interact', 'idle']);
    expect(performObjectAction).toHaveBeenCalledTimes(0);
  });

  it('does not call the earlier onArrive when a second startBoyWalk retargets the walk before arrival', () => {
    // Given the boy at x 0 walking to a bed at x 100 whose onArrive is firstOnArrive,
    // When a second startBoyWalk to a desk at x 50 starts before the boy arrives, and the clock runs to its arrival,
    // Then the second onArrive plays the interact, firstOnArrive is never called, and the stale arrival does nothing.
    const fake = makeFakeWalkScene(0);
    const firstOnArrive = vi.fn();
    const secondOnArrive = vi.fn(() => {
      fake.order.push('onArrive');
      playArrivalInteract(fake.characters);
    });

    startBoyWalk(fake.scene, targetAt(100), firstOnArrive);
    startBoyWalk(fake.scene, targetAt(50), secondOnArrive);
    fake.runUntilArrival();
    fake.finishInteract();

    expect(Math.abs(fake.boy.x - 50)).toBeLessThanOrEqual(ARRIVAL_PX);
    expect(secondOnArrive).toHaveBeenCalledTimes(1);
    expect(fake.order).toEqual(['onArrive', 'interact', 'idle']);
    expect(firstOnArrive).not.toHaveBeenCalled();

    // The first walk's arrival callback is still held by the fake boy; firing it now must not reach onArrive.
    fake.walks[0].onArrive();
    expect(firstOnArrive).not.toHaveBeenCalled();
    expect(fake.order).toEqual(['onArrive', 'interact', 'idle']);
  });
});
