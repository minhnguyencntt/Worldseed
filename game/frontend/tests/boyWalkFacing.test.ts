import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveFacing } from '@game/engine/characterAnimation';
import type { SceneObject } from '@game/entities/SceneObject';
import {
  startBoyWalk,
  type BoyWalkDeps,
  type BoyWalkScene,
  type WalkFacing,
} from '../src/phaser/boyWalk';
import { createStepper } from '../src/phaser/stepSounds';

// Phaser is mocked: boyWalk.ts only type-imports it at this level, so the mock keeps any runtime import inert.
vi.mock('phaser', () => ({ default: { Scene: class {} } }));

// A fake boy scene adapter: the x and facing setters are vi.fn spies, walkTo is a spy, and no Phaser runtime is used.
function makeFakeBoyScene(startX: number) {
  let x = startX;
  let facing: WalkFacing = 'right';
  const xSpy = vi.fn((_v: number) => undefined);
  const facingSpy = vi.fn((_v: WalkFacing) => undefined);
  const walkTo = vi.fn((_toX: number, _onArrive: () => void) => undefined);
  const boy: BoyWalkDeps = {
    get x() {
      return x;
    },
    set x(value: number) {
      xSpy(value);
      x = value;
    },
    get facing() {
      return facing;
    },
    set facing(value: WalkFacing) {
      facingSpy(value);
      facing = value;
    },
    walkTo,
  };
  const scene: BoyWalkScene = { boy, session: { seq: 0 }, stepper: createStepper() };
  return {
    scene,
    x: xSpy,
    facing: facingSpy,
    walkTo,
    read: () => x,
  };
}

// A scene object stub whose walk target is the given x; walkTargetX reads spec.position.x.
function targetAt(x: number): SceneObject {
  return { spec: { id: 'bed', position: { x } } } as unknown as SceneObject;
}

describe('boyWalkFacing: facing is set before the walk starts and only boy.walkTo moves boy.x', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('sets facing before the boy starts walking', () => {
    // Given the boy at x 0 with the walk target at x 300,
    // When the walk starts,
    // Then facing is set to 'right' before walkTo is called.
    const fake = makeFakeBoyScene(0);

    startBoyWalk(fake.scene, targetAt(300), () => undefined);

    expect(fake.facing).toHaveBeenCalledWith('right');
    expect(fake.walkTo).toHaveBeenCalledTimes(1);
    expect(fake.facing.mock.invocationCallOrder[0]).toBeLessThan(fake.walkTo.mock.invocationCallOrder[0]);
  });

  it('faces left and keeps facing when equal', () => {
    // Given a target left of the boy, When resolveFacing runs,
    // Then it returns 'left';
    // Given a target equal to the boy's x with previous facing 'left', When resolveFacing runs,
    // Then it keeps 'left'.
    expect(resolveFacing(300, 0)).toBe('left');
    expect(resolveFacing(0, 0, 'left')).toBe('left');
  });

  it('writes boy.x only through boy.walkTo', () => {
    // Given the boy at x 0 and a walk started toward x 300,
    // When the walk starts,
    // Then no x write happens in startBoyWalk itself, and the walk is handed to boy.walkTo with target 300.
    const fake = makeFakeBoyScene(0);

    startBoyWalk(fake.scene, targetAt(300), () => undefined);

    expect(fake.x).not.toHaveBeenCalled();
    // The object at x 300 is walked to its side stop, 6 px left of it (x 294).
    expect(fake.walkTo).toHaveBeenCalledWith(294, expect.any(Function));
    expect(fake.read()).toBe(0);
  });
});
