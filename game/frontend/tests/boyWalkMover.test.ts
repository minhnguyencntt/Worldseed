import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoyWalkDeps, BoyWalkScene } from '../src/phaser/boyWalk';
import type { SceneObject } from '@game/entities/SceneObject';

// Phaser is mocked: boyWalk.ts only type-imports it, so the mock keeps any runtime import inert.
vi.mock('phaser', () => ({ default: { Scene: class {} } }));

// performObjectAction is the external action dispatcher: mocked so the test only observes the call.
vi.mock('../src/runtime/objectActions', () => ({ performObjectAction: vi.fn() }));

import { performObjectAction } from '../src/runtime/objectActions';
import { startBoyWalk, stepBoyWalkX, WALK_SPEED_PX_PER_S, ARRIVAL_PX } from '../src/phaser/boyWalk';

// Unit test for UNIT-532 (REQ-258): the walk mover moves the boy at WALK_SPEED_PX_PER_S, stops within ARRIVAL_PX,
// and a walk replaced by a later startBoyWalk never calls its earlier onArrive.
// Fake clock: elapsed time is passed in explicitly; no real timers, no Phaser, no browser.
const FRAME_S = 1 / 60;

// A fake scene whose boy sprite has a numeric x and a walkTo that records each walk's arrival callback.
function fakeScene(startX: number) {
  const boy: BoyWalkDeps & { x: number } = { x: startX, facing: 'right', walkTo: vi.fn() };
  const scene = { boy, session: { seq: 0 } } as unknown as BoyWalkScene;
  return { scene, boy };
}

// A fake SceneObject whose walk target is its position x.
function objectAt(id: string, x: number): SceneObject {
  return { spec: { id, position: { x } } } as unknown as SceneObject;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('boyWalkMover: stepBoyWalkX moves the boy at the walk speed', () => {
  it('moves x by WALK_SPEED_PX_PER_S (60 px) per elapsed second toward the target', () => {
    // Given the boy at x 100 walking toward x 200,
    // When stepBoyWalkX runs for 0.5 s, Then x is 130 (30 px),
    // and when it runs for a further 0.5 s, Then x is 160 (60 px in total).
    expect(WALK_SPEED_PX_PER_S).toBe(60);
    const half = stepBoyWalkX(100, 200, 0.5);
    expect(half).toBe(130);
    const full = stepBoyWalkX(half, 200, 0.5);
    expect(full).toBe(160);
  });

  it('stops within ARRIVAL_PX (4 px) of the target when stepped from x 100 to x 200', () => {
    // Given the boy at x 100 and a target at x 200,
    // When stepBoyWalkX is applied one frame at a time until the remaining distance is within ARRIVAL_PX,
    // Then the boy is within 4 px of x 200, the previous frame was still more than 4 px away, and the boy never passes x 200.
    const { boy } = fakeScene(100);
    let previousDistance = Math.abs(200 - boy.x);
    let steps = 0;
    while (Math.abs(200 - boy.x) > ARRIVAL_PX && steps < 1000) {
      previousDistance = Math.abs(200 - boy.x);
      boy.x = stepBoyWalkX(boy.x, 200, FRAME_S);
      steps++;
    }
    expect(ARRIVAL_PX).toBe(4);
    expect(Math.abs(200 - boy.x)).toBeLessThanOrEqual(ARRIVAL_PX);
    expect(previousDistance).toBeGreaterThan(ARRIVAL_PX);
    expect(boy.x).toBeLessThanOrEqual(200);
    expect(steps).toBeLessThan(1000);
  });
});

describe('boyWalkMover: a replaced walk never calls its earlier onArrive', () => {
  it('does not call the first onArrive when startBoyWalk is called a second time', () => {
    // Given a walk started to x 160 with onArriveA,
    // When a second startBoyWalk to x 40 with onArriveB is started before the first walk arrives,
    // And each walk's arrival callback is fired in turn,
    // Then onArriveA is never called, and onArriveB is called exactly once.
    const { scene, boy } = fakeScene(100);
    const onArriveA = vi.fn();
    const onArriveB = vi.fn();

    startBoyWalk(scene, objectAt('bed', 160), onArriveA);
    startBoyWalk(scene, objectAt('door', 40), onArriveB);

    const walkToCalls = vi.mocked(boy.walkTo).mock.calls;
    expect(walkToCalls).toHaveLength(2);
    const firstArrival = walkToCalls[0][1];
    const secondArrival = walkToCalls[1][1];

    firstArrival();
    expect(onArriveA).not.toHaveBeenCalled();

    secondArrival();
    expect(onArriveA).not.toHaveBeenCalled();
    expect(onArriveB).toHaveBeenCalledTimes(1);
    expect(performObjectAction).toHaveBeenCalledTimes(1);
    expect(vi.mocked(performObjectAction).mock.calls[0]).toEqual(['door', 'inspect']);
  });
});
