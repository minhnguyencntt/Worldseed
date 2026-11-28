import { describe, it, expect } from 'vitest';
import type { ObjectDef } from '../src/state/types';
import { walkTargetX } from '../src/engine/walkTarget';

describe('walkTargetX', () => {
  // Given an object with interaction bounds, When the walk target x is read,
  // Then it is position.x + (bounds.x + width / 2) * scale: the bounds are local to the object.
  it('returns the bounds centre x when interactionBounds is set', () => {
    const object: ObjectDef = {
      id: 'desk',
      name: 'Desk',
      description: 'A small wooden desk.',
      actions: [],
      position: { x: 10, y: 50 },
      interactionBounds: { x: 100, y: 40, width: 40, height: 30 },
    };

    // 10 + (100 + 40 / 2) * 1 = 130
    expect(walkTargetX(object)).toBe(130);
  });

  // Given an object without interaction bounds, When the walk target x is read,
  // Then it is the object's position x.
  it('returns the position x when interactionBounds is not set', () => {
    const object: ObjectDef = {
      id: 'poster',
      name: 'Poster',
      description: 'A poster on the wall.',
      actions: [],
      position: { x: 75, y: 20 },
    };

    expect(walkTargetX(object)).toBe(75);
  });
});
