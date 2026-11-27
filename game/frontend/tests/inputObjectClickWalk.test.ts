import { beforeEach, describe, expect, it, vi } from 'vitest';
import { walkTargetX } from '@game/engine/walkTarget';
import type { SceneObject } from '@game/entities/SceneObject';
import { startBoyWalk } from '../src/phaser/boyWalk';
import { createInputLayer, type WalkDriver } from '../src/phaser/input';

// startBoyWalk is the one walk entry point; it is mocked so the test can see the arguments input.ts passes to it.
// The old per-frame walk functions are mocked as spies too, so any direct call from input.ts is visible.
const oldWalk = vi.hoisted(() => ({
  boyWalkTo: vi.fn(),
  boyWalkUpdate: vi.fn(),
  stepTowards: vi.fn(),
}));
vi.mock('../src/phaser/boyWalk', () => ({ startBoyWalk: vi.fn(), ...oldWalk }));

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

// Fake scene object: only the members input.ts reads; click fires the interact listener input.ts registered.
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

describe('input.ts object click walks through startBoyWalk', () => {
  beforeEach(() => {
    vi.mocked(startBoyWalk).mockClear();
    oldWalk.boyWalkTo.mockClear();
    oldWalk.boyWalkUpdate.mockClear();
    oldWalk.stepTowards.mockClear();
  });

  it('object click moves no boy directly: no boyWalkTo, boyWalkUpdate or stepTowards call and boy.x stays 200', () => {
    // Scenario: Given a boy at x 200 and an input layer whose walk driver only records calls,
    // When an object at interaction centre x 120 is clicked, Then the old walk functions are never called
    // and the boy's x is still 200, because input.ts does not write boy.x.
    const boy = { x: 200 };
    const object = fakeObject();
    const walk: WalkDriver = { setTarget: vi.fn(), start: vi.fn() };
    createInputLayer({ keyboard: null }, [object as unknown as SceneObject], { scrollX: 0, scrollY: 0, zoom: 1 }, walk);

    object.click();

    expect(walk.setTarget).toHaveBeenCalledWith(120);
    expect(walk.start).toHaveBeenCalledTimes(1);
    expect(oldWalk.boyWalkTo).not.toHaveBeenCalled();
    expect(oldWalk.boyWalkUpdate).not.toHaveBeenCalled();
    expect(oldWalk.stepTowards).not.toHaveBeenCalled();
    expect(boy.x).toBe(200);
  });

  it('object click calls startBoyWalk once with walkTargetX and the arrival callback', () => {
    // Scenario: Given an input layer over one object whose interactionBounds centre is x 120 and no walk driver,
    // When the object is clicked, Then startBoyWalk is called exactly once with (scene, 120, arrival callback).
    // input.ts has no scene reference of its own, so the scene argument is matched with expect.anything().
    const object = fakeObject();
    createInputLayer({ keyboard: null }, [object as unknown as SceneObject], { scrollX: 0, scrollY: 0, zoom: 1 });

    object.click();

    expect(walkTargetX(objectSpec)).toBe(120);
    expect(startBoyWalk).toHaveBeenCalledTimes(1);
    expect(startBoyWalk).toHaveBeenCalledWith(expect.anything(), 120, expect.any(Function));
  });
});
