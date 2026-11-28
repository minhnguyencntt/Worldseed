import type { ObjectDef } from '../state/types';

// Takes only the fields it reads, so both the state ObjectDef and the authored ObjectSpec fit.
export function walkTargetX(object: Pick<ObjectDef, 'position' | 'scale' | 'interactionBounds'>): number {
  if (object.interactionBounds) {
    const b = object.interactionBounds;
    return (object.position?.x ?? 0) + (b.x + b.width / 2) * (object.scale ?? 1);
  }
  return object.position?.x ?? 0;
}
