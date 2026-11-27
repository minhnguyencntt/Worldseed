import { beforeEach, describe, expect, it, vi } from 'vitest';
import { walkTargetX } from '@game/engine/walkTarget';
import type { SceneObject } from '@game/entities/SceneObject';
import { startBoyWalk } from '../src/phaser/boyWalk';
import { createInputLayer, type WalkDriver } from '../src/phaser/input';

// startBoyWalk is the walk entry point; it is mocked so the test can see the arguments input.ts routes to it.
vi.mock('../src/phaser/boyWalk', () => ({ startBoyWalk: vi.fn() }));

// The event bus is an external boundary; mock it so the click path has no side effects.
vi.mock('../src/phaser/events', () => ({
  phaserToReact: { emit: vi.fn(), on: vi.fn(), off: vi.fn(), clear: vi.fn() },
}));

// Object spec: walkTargetX is the centre of interactionBounds (100 + 40 / 2 = 120), which differs from position.x (300).
const objectSpec = {
  id: 'desk',
  position: { x: 300, y: 0 },
  interactionBounds: { x: 100, y: 0, width: 40, height: 20 },
  actions: [{ id: 'inspect' }],
};

// Fake scene object: only the members input.ts reads, with a click that fires the registered interact listener.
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

// Fake scene handed to startBoyWalk. The walk is mocked, so the scene only needs to be a distinct object.
const fakeScene = { boy: { x: 0, facing: 'right', walkTo() {} } };

describe('inputObjectClickWalk', () => {
  beforeEach(() => {
    vi.mocked(startBoyWalk).mockClear();
  });

  it('an object click calls startBoyWalk once with the scene, the clicked object and an arrival callback', () => {
    // Scenario: Given an input layer whose walk driver starts walks through startBoyWalk for the scene,
    // When the object is clicked, Then startBoyWalk is called once with that scene, the clicked object
    // and a function as the arrival callback.
    const object = fakeObject();
    const walk: WalkDriver = {
      setTarget: vi.fn(),
      start: (target, onArrive) => startBoyWalk(fakeScene as never, target, onArrive),
    };
    createInputLayer({ keyboard: null }, [object as unknown as SceneObject], { scrollX: 0, scrollY: 0, zoom: 1 }, walk);

    object.click();

    expect(startBoyWalk).toHaveBeenCalledTimes(1);
    expect(startBoyWalk).toHaveBeenCalledWith(fakeScene, object, expect.any(Function));
  });

  it('an object click sets the walk target x to walkTargetX(object) before starting the walk', () => {
    // Scenario: Given an input layer with an object whose interactionBounds centre is x 120,
    // When the object is clicked, Then the walk driver receives walkTargetX(object) = 120 as the target x,
    // and that setTarget happens before the walk starts.
    const object = fakeObject();
    const calls: string[] = [];
    const walk: WalkDriver = {
      setTarget: vi.fn(() => { calls.push('setTarget'); }),
      start: () => { calls.push('start'); },
    };
    createInputLayer({ keyboard: null }, [object as unknown as SceneObject], { scrollX: 0, scrollY: 0, zoom: 1 }, walk);

    object.click();

    expect(walkTargetX(objectSpec)).toBe(120);
    expect(walk.setTarget).toHaveBeenCalledWith(120);
    expect(calls).toEqual(['setTarget', 'start']);
  });

  it('the arrival callback passed to startBoyWalk reports arrival for the clicked object exactly once', () => {
    // Scenario: Given an object click that started a walk, When the arrival callback passed to startBoyWalk runs,
    // Then the walk driver's arrive is called once with that same object.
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
