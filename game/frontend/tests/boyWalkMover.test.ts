import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoyWalkScene, BoyWalkDeps } from '../src/phaser/boyWalk';
import type { SceneObject } from '@game/entities/SceneObject';

// Phaser is mocked: boyWalk.ts only type-imports it, so the mock keeps any runtime import inert.
vi.mock('phaser', () => ({ default: { Scene: class {} } }));

// performObjectAction is the external action dispatcher: mocked so the test only observes the call.
vi.mock('../src/runtime/objectActions', () => ({ performObjectAction: vi.fn() }));

import { startBoyWalk, advanceBoyWalk, createBoyWalkSession, WALK_SPEED_PX_PER_S, ARRIVAL_PX } from '../src/phaser/boyWalk';

// Unit test for UNIT-500 (REQ-245): the boy reaches arrival only through startBoyWalk,
// and a walk replaced by a later startBoyWalk never calls its onArrive.
// Fake clock: the mover is driven in 1000/60 ms steps; no real timers, no Phaser, no browser.
const STEP_MS = 1000 / 60;

function fakeScene(startX: number): BoyWalkScene {
  const boy: BoyWalkDeps = { x: startX, facing: 'right', walkTo: vi.fn() };
  return { boy, session: createBoyWalkSession() } as unknown as BoyWalkScene;
}

// Advances the fake clock by ms, one 1000/60 ms step at a time, through the single walk mover.
function advance(scene: BoyWalkScene, ms: number): void {
  const steps = Math.round(ms / STEP_MS);
  for (let i = 0; i < steps; i++) advanceBoyWalk(scene, STEP_MS / 1000);
}

// A fake SceneObject whose walk target is its position x.
function objectAt(id: string, x: number): SceneObject {
  return { spec: { id, position: { x } } } as unknown as SceneObject;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('boyWalkMover: single walk constants exported from boyWalk.ts', () => {
  it('exposes_single_walk_constants: walk speed is 60 px/s and arrival tolerance is 4 px', () => {
    // Given the walk mover module boyWalk.ts,
    // When its walk speed and arrival constants are imported,
    // Then WALK_SPEED_PX_PER_S is 60 and ARRIVAL_PX is 4.
    expect(WALK_SPEED_PX_PER_S).toBe(60);
    expect(ARRIVAL_PX).toBe(4);
  });
});

describe('boyWalkMover: walks reach arrival only through startBoyWalk', () => {
  it('calls onArrive exactly once between 0.9 s and 1.0 s when walking from x 100 to x 160', () => {
    // Given the boy at x 100 and a walk started to x 160 with onArriveA,
    // When 0.9 s elapse, Then onArriveA has not been called,
    // and when 1.0 s elapse, Then onArriveA has been called exactly once.
    const scene = fakeScene(100);
    const onArriveA = vi.fn();
    startBoyWalk(scene, objectAt('bed', 160), onArriveA);

    advance(scene, 900);
    expect(onArriveA).not.toHaveBeenCalled();

    advance(scene, 100);
    expect(onArriveA).toHaveBeenCalledTimes(1);
  });

  it('never calls the replaced walk onArrive when a second startBoyWalk to x 40 comes before arrival', () => {
    // Given a walk to x 160 with onArriveA, and the boy still walking,
    // When a second startBoyWalk to x 40 with onArriveB is started before arrival,
    // Then onArriveA is never called, and onArriveB is called exactly once on arrival at x 40.
    const scene = fakeScene(100);
    const onArriveA = vi.fn();
    const onArriveB = vi.fn();
    startBoyWalk(scene, objectAt('bed', 160), onArriveA);
    advance(scene, 500);
    expect(onArriveA).not.toHaveBeenCalled();

    startBoyWalk(scene, objectAt('door', 40), onArriveB);
    advance(scene, 3000);

    expect(onArriveA).not.toHaveBeenCalled();
    expect(onArriveB).toHaveBeenCalledTimes(1);
  });
});
