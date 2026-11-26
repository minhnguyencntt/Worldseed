import type { ObjectDef } from '../state/types';

export function walkTargetX(object: ObjectDef): number {
  if (object.interactionBounds) {
    const b = object.interactionBounds;
    return b.x + b.width / 2;
  }
  return object.position?.x ?? 0;
}
