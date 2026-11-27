import type { ObjectDef } from '../state/types';

// Takes only the fields it reads, so both the state ObjectDef and the authored ObjectSpec fit.
export function walkTargetX(object: Pick<ObjectDef, 'position' | 'interactionBounds'>): number {
  if (object.interactionBounds) {
    const b = object.interactionBounds;
    return b.x + b.width / 2;
  }
  return object.position?.x ?? 0;
}
