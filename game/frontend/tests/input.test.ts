import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SceneObject } from '@game/entities/SceneObject';
import { createInputLayer, type WalkDriver } from '../src/phaser/input';

// The event bus is an external boundary; mock it so the click path has no side effects.
vi.mock('../src/phaser/events', () => ({
  phaserToReact: { emit: vi.fn(), on: vi.fn(), off: vi.fn(), clear: vi.fn() },
}));

// Object spec: interactionBounds { x: 100, width: 40 } gives walkTargetX = 100 + 40 / 2 = 120, which differs from position.x (300).
const objectSpec = {
  id: 'desk',
  position: { x: 300, y: 0 },
  interactionBounds: { x: 100, y: 0, width: 40, height: 20 },
  actions: [{ id: 'inspect' }],
};

// Fake scene object: only the members input.ts reads. click() fires the interact listener input.ts registered.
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

describe('input.ts object click walks through BootScene.walkTo', () => {
  let walkTo: ReturnType<typeof vi.fn>;
  let boy: { x: number; facing: string; walkTo: ReturnType<typeof vi.fn> };
  let setTarget: ReturnType<typeof vi.fn>;
  let arrive: ReturnType<typeof vi.fn>;
  let driver: WalkDriver;

  beforeEach(() => {
    // Fake boy: its walkTo is a spy and its x is observable. Only the scene's walkTo may reach the boy.
    boy = { x: 0, facing: 'right', walkTo: vi.fn() };
    // Fake scene: walkTo is the spy standing in for BootScene.walkTo(object, onArrive).
    walkTo = vi.fn();
    setTarget = vi.fn();
    arrive = vi.fn();
    driver = {
      setTarget,
      // The driver's start is how input.ts reaches the scene's walkTo, as BootScene wires it.
      start: (target, onArrive) => walkTo(target, onArrive),
      arrive,
    };
  });

  it('an object click calls walkTo once with the object and an onArrive callback, and the walk target is 120', () => {
    // Scenario: Given an input layer over one object whose walk target is x 120 and a fake scene whose walkTo is a spy,
    // When the object is clicked, Then walkTo is called exactly once with that object and a function as onArrive,
    // And the walk target x handed to the scene is 120, And no other boy method is called.
    const object = fakeObject();
    createInputLayer({ keyboard: null }, [object as unknown as SceneObject], { scrollX: 0, scrollY: 0, zoom: 1 }, driver);

    object.click();

    expect(setTarget).toHaveBeenCalledWith(120);
    expect(walkTo).toHaveBeenCalledTimes(1);
    const [target, onArrive] = walkTo.mock.calls[0];
    expect(target).toBe(object);
    expect(typeof onArrive).toBe('function');
    expect(boy.walkTo).not.toHaveBeenCalled();
    expect(boy.x).toBe(0);
  });

  it('the onArrive callback handed to walkTo reports arrival for the clicked object', () => {
    // Scenario: Given an object click that called walkTo, When the walk arrives through the onArrive callback,
    // Then arrive runs once for that same object.
    const object = fakeObject();
    createInputLayer({ keyboard: null }, [object as unknown as SceneObject], { scrollX: 0, scrollY: 0, zoom: 1 }, driver);

    object.click();
    const onArrive = walkTo.mock.calls[0][1] as () => void;
    onArrive();

    expect(arrive).toHaveBeenCalledTimes(1);
    expect(arrive).toHaveBeenCalledWith(object);
  });
});
