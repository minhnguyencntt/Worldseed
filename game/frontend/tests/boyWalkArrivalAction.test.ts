import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoyWalkScene, BoyWalkDeps } from '../src/phaser/boyWalk';
import type { SceneObject } from '@game/entities/SceneObject';
import { createStepper } from '../src/phaser/stepSounds';

// Phaser is mocked: boyWalk.ts only type-imports it, so the mock keeps any runtime import inert.
vi.mock('phaser', () => ({ default: { Scene: class {} } }));

// performObjectAction is the external action dispatcher: mocked so the test only observes the call.
vi.mock('../src/runtime/objectActions', () => ({ performObjectAction: vi.fn() }));

import { performObjectAction } from '../src/runtime/objectActions';
import { advanceBoyWalk, startBoyWalk, WALK_SPEED_PX_PER_S } from '../src/phaser/boyWalk';

const STEP_MS = 10;

// A fake clock: the walk advances only when the test moves time forward, in fixed steps.
function advanceClock(ms: number, tick: (dtMs: number) => void): void {
  for (let elapsed = 0; elapsed < ms; elapsed += STEP_MS) {
    tick(STEP_MS);
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(performObjectAction).mockClear();
});

describe('boyWalk arrival action', () => {
  it('runs the action once on arrival before interact', () => {
    // Scenario: Given a walk from x 0 to the bed at x 60 at 60 px per second,
    // When the clock reaches 0.5 s, Then performObjectAction has zero calls.
    // Scenario: When the clock reaches 1 s, Then performObjectAction is called once with the object id,
    // and it is called before the animation is set to 'interact'.
    const setAnimation = vi.fn();
    let walkTick: ((dtMs: number) => void) | null = null;

    // The fake boy's walkTo only records the walk; the fake clock steps the real scene through advanceBoyWalk.
    const boy: BoyWalkDeps = {
      x: 0,
      facing: 'right',
      walkTo(_toX: number, _onArrive: () => void) {
        walkTick = (dtMs) => advanceBoyWalk(scene, dtMs / 1000);
      },
    };
    const scene = { boy, session: { seq: 0 }, stepper: createStepper() } as unknown as BoyWalkScene;
    const bed = { spec: { id: 'bed', position: { x: 60 } } } as unknown as SceneObject;

    // The arrival callback sets the animation; the action must already have run when it does.
    startBoyWalk(scene, bed, () => {
      setAnimation('interact');
    });

    expect(WALK_SPEED_PX_PER_S).toBe(60);
    expect(walkTick).not.toBeNull();
    const tick = walkTick as unknown as (dtMs: number) => void;

    advanceClock(500, tick);
    expect(performObjectAction).toHaveBeenCalledTimes(0);

    advanceClock(500, tick);
    expect(performObjectAction).toHaveBeenCalledTimes(1);
    expect(vi.mocked(performObjectAction).mock.calls[0][0]).toBe('bed');
    expect(setAnimation).toHaveBeenCalledWith('interact');

    const actionOrder = vi.mocked(performObjectAction).mock.invocationCallOrder[0];
    const interactOrder = setAnimation.mock.invocationCallOrder[0];
    expect(actionOrder).toBeLessThan(interactOrder);
  });
});
