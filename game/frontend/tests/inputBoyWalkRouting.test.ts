import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SceneObject } from '@game/entities/SceneObject';
import { startBoyWalk } from '../src/phaser/boyWalk';
import { createInputLayer, type WalkDriver } from '../src/phaser/input';

// startBoyWalk is the only boyWalk export this test touches; it is a spy so the test can see its arguments.
vi.mock('../src/phaser/boyWalk', () => ({ startBoyWalk: vi.fn() }));

// The event bus is an external boundary; mock it so the click path has no side effects.
vi.mock('../src/phaser/events', () => ({
  phaserToReact: { emit: vi.fn(), on: vi.fn(), off: vi.fn(), clear: vi.fn() },
}));

// Fake scene object: only the members input.ts reads. interactionBounds gives walkTargetX
// (x + width / 2 = 100 + 40 / 2 = 120), which differs from position.x so the test can tell them apart.
const objectSpec = {
  id: 'desk',
  position: { x: 300, y: 0 },
  interactionBounds: { x: 100, y: 0, width: 40, height: 20 },
  actions: [],
};

function fakeObject() {
  let onClick: (() => void) | null = null;
  return {
    spec: objectSpec,
    isFocused: false,
    onInteract(fn: () => void) { onClick = fn; },
    onHoverChange() {},
    getBounds() { return { x: 100, y: 0, width: 40, height: 20 }; },
    focus() {},
    blur() {},
    handleKey() {},
    click() {
      if (!onClick) throw new Error('object has no interact listener');
      onClick();
    },
  };
}

// Fake scene handed to startBoyWalk. The walk itself is mocked, so the scene only needs to be a distinct object.
const fakeScene = { boy: { x: 0, facing: 'right', walkTo() {} } };

describe('inputBoyWalkRouting', () => {
  beforeEach(() => {
    vi.mocked(startBoyWalk).mockClear();
  });

  it('an object click in input.ts calls startBoyWalk once with the scene, the object and an arrival callback', () => {
    // Given an input layer whose walk driver hands start to startBoyWalk, the way BootScene does,
    // and an object with interactionBounds, When the object is clicked, Then startBoyWalk is called once with
    // that scene, that object and a function as the arrival callback.
    const object = fakeObject();
    const arrive = vi.fn();
    const calls: string[] = [];
    const walk: WalkDriver = {
      setTarget: vi.fn(() => { calls.push('setTarget'); }),
      start: (target, onArrive) => {
        calls.push('start');
        startBoyWalk(fakeScene as never, target, onArrive);
      },
      arrive,
    };
    createInputLayer({ keyboard: null }, [object as unknown as SceneObject], { scrollX: 0, scrollY: 0, zoom: 1 }, walk);

    object.click();

    expect(startBoyWalk).toHaveBeenCalledTimes(1);
    const [scene, target, onArrive] = vi.mocked(startBoyWalk).mock.calls[0];
    expect(scene).toBe(fakeScene);
    expect(target).toBe(object);
    expect(typeof onArrive).toBe('function');
    expect(calls).toEqual(['setTarget', 'start']);
  });

  it('the target x passed on the click is walkTargetX(object), 120, not the object position x', () => {
    // Given the same click path, When the object is clicked, Then the walk target set before start is
    // walkTargetX(object) = 120, the interaction-bounds centre.
    const object = fakeObject();
    const walk: WalkDriver = {
      setTarget: vi.fn(),
      start: (target, onArrive) => startBoyWalk(fakeScene as never, target, onArrive),
    };
    createInputLayer({ keyboard: null }, [object as unknown as SceneObject], { scrollX: 0, scrollY: 0, zoom: 1 }, walk);

    object.click();

    expect(walk.setTarget).toHaveBeenCalledTimes(1);
    expect(vi.mocked(walk.setTarget).mock.calls[0][0]).toBe(120);
    expect(vi.mocked(walk.setTarget).mock.calls[0][0]).not.toBe(objectSpec.position.x);
  });

  it('the arrival callback input.ts passes to startBoyWalk runs the object arrival, not undefined', () => {
    // Given a click that reaches startBoyWalk, When the arrival callback that startBoyWalk received is invoked,
    // Then the object's arrival (walk.arrive) runs once with that object, so input.ts did not pass undefined.
    const object = fakeObject();
    const arrive = vi.fn();
    const walk: WalkDriver = {
      setTarget: vi.fn(),
      start: (target, onArrive) => startBoyWalk(fakeScene as never, target, onArrive),
      arrive,
    };
    createInputLayer({ keyboard: null }, [object as unknown as SceneObject], { scrollX: 0, scrollY: 0, zoom: 1 }, walk);

    object.click();
    const onArrive = vi.mocked(startBoyWalk).mock.calls[0][2];
    onArrive();

    expect(arrive).toHaveBeenCalledTimes(1);
    expect(arrive).toHaveBeenCalledWith(object);
  });
});
