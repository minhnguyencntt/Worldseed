import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveFacing } from '@game/engine/characterAnimation';
import type { SceneObject } from '@game/entities/SceneObject';
import {
  setPendingWalkX,
  startBoyWalk,
  stepBoyWalkX,
  type BoyWalkDeps,
  type BoyWalkScene,
  type WalkFacing,
} from '../src/phaser/boyWalk';
import { boyWalkUpdate } from '../src/phaser/boyWalkScene';

// Phaser is mocked: boyWalk.ts only type-imports it at this level, so the mock keeps any runtime import inert.
vi.mock('phaser', () => ({ default: { Scene: class {} } }));

const TICK_MS = 16;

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
  const scene: BoyWalkScene = { boy, session: { seq: 0 } };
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

describe('boyWalkFacing: facing is set before the first step and only the mover writes boy.x', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('sets facing before the first x step', () => {
    // Given the boy at x 0 with the walk target at x 300,
    // When the walk starts and its first update runs,
    // Then facing is set to 'right' before the first x write.
    const fake = makeFakeBoyScene(0);
    setPendingWalkX(fake.scene, 300);

    startBoyWalk(fake.scene, targetAt(300), () => undefined);
    boyWalkUpdate(fake.scene, TICK_MS);

    expect(fake.x).toHaveBeenCalled();
    expect(fake.facing.mock.invocationCallOrder[0]).toBeLessThan(fake.x.mock.invocationCallOrder[0]);
    expect(fake.facing).toHaveBeenCalledWith('right');
  });

  it('faces left and keeps facing when equal', () => {
    // Given a target left of the boy, When resolveFacing runs,
    // Then it returns 'left';
    // Given a target equal to the boy's x with previous facing 'left', When resolveFacing runs,
    // Then it keeps 'left'.
    expect(resolveFacing(300, 0)).toBe('left');
    expect(resolveFacing(0, 0, 'left')).toBe('left');
  });

  it('writes boy.x only with mover results', () => {
    // Given the boy at x 0 walking to x 300 with a mocked clock,
    // When the walk runs to its target one tick at a time,
    // Then every recorded x write equals the matching stepBoyWalkX output and no other x write occurs.
    const fake = makeFakeBoyScene(0);
    setPendingWalkX(fake.scene, 300);
    startBoyWalk(fake.scene, targetAt(300), () => undefined);

    // startBoyWalk alone must not write x: the mover is the only writer.
    expect(fake.x).not.toHaveBeenCalled();

    const expectedWrites: number[] = [];
    let previous = fake.read();
    for (let i = 0; i < 1000 && fake.read() !== 300; i++) {
      boyWalkUpdate(fake.scene, TICK_MS);
      expectedWrites.push(stepBoyWalkX(previous, 300, TICK_MS / 1000));
      previous = fake.read();
    }

    expect(fake.read()).toBe(300);
    expect(fake.x.mock.calls.every(([v]) => Number.isFinite(v))).toBe(true);
    expect(fake.x.mock.calls.map(([v]) => v)).toEqual(expectedWrites);
  });
});
