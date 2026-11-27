import { beforeEach, describe, expect, it, vi } from 'vitest';
import { walkTargetX } from '@game/engine/walkTarget';
import type { SceneObject } from '@game/entities/SceneObject';
import { startBoyWalk } from '../src/phaser/boyWalk';
import { createInputLayer } from '../src/phaser/input';

// startBoyWalk is the one walk entry point; it is mocked so the test can see the arguments input.ts passes to it.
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

// The real input layer is built with no walk driver: input.ts itself must route the click to startBoyWalk.
function clickObject() {
  const object = fakeObject();
  createInputLayer({ keyboard: null }, [object as unknown as SceneObject], { scrollX: 0, scrollY: 0, zoom: 1 });
  object.click();
  return object;
}

describe('input.ts object click walks through startBoyWalk', () => {
  beforeEach(() => {
    vi.mocked(startBoyWalk).mockClear();
  });

  it('an object click in input.ts calls startBoyWalk once with a scene, walkTargetX(object) and an arrival callback', () => {
    // Scenario: Given an input layer over one object whose interactionBounds centre is x 120,
    // When the object is clicked, Then startBoyWalk is called exactly once with the scene,
    // walkTargetX(object) = 120 and a function as the arrival callback.
    clickObject();

    expect(walkTargetX(objectSpec)).toBe(120);
    expect(startBoyWalk).toHaveBeenCalledTimes(1);
    expect(startBoyWalk).toHaveBeenCalledWith(expect.anything(), 120, expect.any(Function));
  });
});
