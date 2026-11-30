import { BACKGROUND_DEPTH, RUG_DEPTH, objectDepth, boyDepth } from '../layout/roomDepth';
import type { Box } from '../layout/roomLayout';

type DepthSprite = { setDepth: (depth: number) => unknown };

function isBackground(id: string): boolean {
  return id === 'room/background' || id.endsWith('/background');
}

function isRug(id: string): boolean {
  return id === 'rug' || id.endsWith('/rug');
}

// Sets sprite depth from object base-y rules; the room plate and rug stay under furniture.
export function applyObjectDepth(sprite: DepthSprite, id: string, bounds: Box): void {
  if (isBackground(id)) {
    sprite.setDepth(BACKGROUND_DEPTH);
    return;
  }
  sprite.setDepth(isRug(id) ? RUG_DEPTH : objectDepth(bounds));
}

// Sets boy depth from his feet y (sprite.y when origin is at the feet).
export function applyBoyDepth(boy: DepthSprite & { y: number }): void {
  boy.setDepth(boyDepth(boy.y));
}
