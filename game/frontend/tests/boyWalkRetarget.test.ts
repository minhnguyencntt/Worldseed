import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoyWalkDeps, BoyWalkScene, BoyWalkSession } from '../src/phaser/boyWalk';
import type { SceneObject } from '@game/entities/SceneObject';
import { createStepper } from '../src/phaser/stepSounds';

// Phaser is mocked: boyWalk.ts only reaches the engine through its sprite helpers, so the mock keeps that import inert.
vi.mock('phaser', () => ({ default: { Scene: class {} } }));

import { advanceBoyWalk, cancelBoyWalk, startBoyWalk } from '../src/phaser/boyWalk';

beforeEach(() => {
  vi.clearAllMocks();
});

// The fake scene the walk reads: a boy whose x is boyX, a facing, a walkTo that only records the call,
// and the walk session. Its update listener feeds the scene's delta (ms) to the walk mover, as BootScene.update does.
interface FakeBoyWalkScene extends BoyWalkScene {
  boyX: number;
  update(deltaMs: number): void;
}

function fakeBoyWalkScene(init: { boyX: number }): FakeBoyWalkScene {
  const scene: FakeBoyWalkScene = {
    boyX: init.boyX,
    boy: {
      get x() { return scene.boyX; },
      set x(value: number) { scene.boyX = value; },
      facing: 'right',
      walkTo: (_toX: number, _onArrive: () => void) => {},
    } as BoyWalkDeps,
    session: { seq: 0 } as BoyWalkSession,
    stepper: createStepper(),
    update(deltaMs: number) {
      advanceBoyWalk(scene, deltaMs / 1000);
    },
  };
  return scene;
}

// A clickable object whose walk target is x: walkTargetX reads its position when it has no interaction bounds.
function sceneObjectAt(id: string, x: number): SceneObject {
  return { spec: { id, position: { x, y: 0 }, actions: [{ id: 'inspect' }] } } as unknown as SceneObject;
}

// Steps the update listener in 16 ms frames until the boy stops moving; returns the largest x reached.
function runUntilStop(scene: FakeBoyWalkScene): number {
  let maxX = scene.boyX;
  for (let frame = 0; frame < 1000; frame++) {
    const before = scene.boyX;
    scene.update(16);
    maxX = Math.max(maxX, scene.boyX);
    if (scene.boyX === before) break;
  }
  return maxX;
}

// Given a walk to x=100 is replaced by a walk to x=20 before the boy arrives,
// When the boy walks until he stops,
// Then he stops at the second target and the second onArrive runs once.
describe('boy walk retarget', () => {
  it('replaces pending target: second startBoyWalk stops the boy at the second target', () => {
    const scene = fakeBoyWalkScene({ boyX: 0 });
    const a = vi.fn();
    const b = vi.fn();

    startBoyWalk(scene, sceneObjectAt('first', 100), a);
    startBoyWalk(scene, sceneObjectAt('second', 20), b);
    const maxX = runUntilStop(scene);

    expect(b).toHaveBeenCalledTimes(1);
    expect(Math.abs(scene.boyX - 20)).toBeLessThanOrEqual(4);
    // The boy never walks on to the replaced target at x=100.
    expect(maxX).toBeLessThanOrEqual(24);
  });

  it('earlier onArrive is not called after the second startBoyWalk replaces the target', () => {
    const scene = fakeBoyWalkScene({ boyX: 0 });
    const a = vi.fn();
    const b = vi.fn();

    startBoyWalk(scene, sceneObjectAt('first', 100), a);
    startBoyWalk(scene, sceneObjectAt('second', 20), b);
    runUntilStop(scene);

    expect(a).not.toHaveBeenCalled();
  });

  it('earlier onArrive is not called after cancelBoyWalk follows the retarget', () => {
    const scene = fakeBoyWalkScene({ boyX: 0 });
    const a = vi.fn();
    const b = vi.fn();

    startBoyWalk(scene, sceneObjectAt('first', 100), a);
    startBoyWalk(scene, sceneObjectAt('second', 20), b);
    cancelBoyWalk(scene.session);
    for (let frame = 0; frame < 100; frame++) scene.update(16);

    expect(a).not.toHaveBeenCalled();
  });

  // Given a walk from x=0 to x=100 at WALK_SPEED 60 px/s,
  // When 1000 ms elapse and the boy then keeps walking,
  // Then he is at x=60 after one second, stops within 4 px of x=100, and arrives once.
  it('speed and arrival: the boy advances 60 px in 1000 ms and stops within 4 px with one onArrive', () => {
    const scene = fakeBoyWalkScene({ boyX: 0 });
    const onArrive = vi.fn();

    startBoyWalk(scene, sceneObjectAt('target', 100), onArrive);
    scene.update(1000);

    expect(Math.abs(scene.boyX - 60)).toBeLessThanOrEqual(0.5);
    expect(onArrive).not.toHaveBeenCalled();

    runUntilStop(scene);

    expect(Math.abs(scene.boyX - 100)).toBeLessThanOrEqual(4);
    expect(onArrive).toHaveBeenCalledTimes(1);
  });
});
