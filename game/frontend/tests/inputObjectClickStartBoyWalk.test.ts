import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SceneObject } from '@game/entities/SceneObject';
import { startBoyWalk } from '../src/phaser/boyWalk';
import { createInputLayer, type WalkDriver } from '../src/phaser/input';

// startBoyWalk is replaced by a spy so the test can see the arguments input.ts's click path hands to it.
vi.mock('../src/phaser/boyWalk', () => ({ startBoyWalk: vi.fn() }));

// The event bus is an external boundary; mock it so the click path has no side effects.
vi.mock('../src/phaser/events', () => ({
  phaserToReact: { emit: vi.fn(), on: vi.fn(), off: vi.fn(), clear: vi.fn() },
}));

// Fake scene object with the members input.ts reads. interactionBounds { x: 100, width: 40 } gives
// walkTargetX = 100 + 40 / 2 = 120, the target x this test pins.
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

// Fake scene handed to startBoyWalk. The walk itself is mocked, so the scene only has to be a distinct object.
const fakeScene = { boy: { x: 0, facing: 'right', walkTo() {} } };

describe('inputObjectClickStartBoyWalk', () => {
  beforeEach(() => {
    vi.mocked(startBoyWalk).mockClear();
  });

  it('an object click at target x=120 calls startBoyWalk exactly once with that target', () => {
    // Given an input layer whose walk driver hands start to startBoyWalk (as BootScene does) and an
    // object whose walk target is x=120, When the object is clicked through the input.ts handler,
    // Then startBoyWalk is called once with that object as the target.
    const object = fakeObject();
    const walk: WalkDriver = {
      setTarget: vi.fn(),
      start: (target, onArrive) => {
        startBoyWalk(fakeScene as never, target, onArrive);
      },
    };
    createInputLayer({ keyboard: null }, [object as unknown as SceneObject], { scrollX: 0, scrollY: 0, zoom: 1 }, walk);

    object.click();

    expect(startBoyWalk).toHaveBeenCalledTimes(1);
    const [, target] = vi.mocked(startBoyWalk).mock.calls[0];
    expect(target).toBe(object);
    expect(walk.setTarget).toHaveBeenCalledWith(120);
  });
});
