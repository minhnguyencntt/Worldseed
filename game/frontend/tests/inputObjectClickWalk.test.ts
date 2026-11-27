import { describe, expect, it, vi } from 'vitest';
import { walkTargetX } from '@game/engine/walkTarget';
import type { SceneObject } from '@game/entities/SceneObject';
import { createInputLayer } from '../src/phaser/input';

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

describe('input.ts object click walks through the walk driver', () => {
  it('object click calls setTarget with walkTargetX 120 and start exactly once', () => {
    // Scenario: Given an input layer over one object whose interactionBounds centre is x 120 and a fake walk driver,
    // When the object is clicked, Then setTarget is called with 120 and start is called exactly once.
    const driver = { setTarget: vi.fn(), start: vi.fn() };
    const object = fakeObject();
    createInputLayer({ keyboard: null }, [object as unknown as SceneObject], { scrollX: 0, scrollY: 0, zoom: 1 }, driver);

    object.click();

    expect(walkTargetX(objectSpec)).toBe(120);
    expect(driver.setTarget).toHaveBeenCalledWith(120);
    expect(driver.start).toHaveBeenCalledTimes(1);
  });
});
