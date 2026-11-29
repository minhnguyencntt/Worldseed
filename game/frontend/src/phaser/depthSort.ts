import { RUG_DEPTH, objectDepth, boyDepth } from '../layout/roomDepth';
import type { Box } from '../layout/roomLayout';

type DepthSprite = { setDepth: (depth: number) => unknown };

function isRug(id: string): boolean {
  return id === 'rug' || id.endsWith('/rug');
}

// Sets sprite depth from object base-y rules; the rug stays at RUG_DEPTH under everything else.
export function applyObjectDepth(sprite: DepthSprite, id: string, bounds: Box): void {
  sprite.setDepth(isRug(id) ? RUG_DEPTH : objectDepth(bounds));
}

// Sets boy depth from his feet y (sprite.y when origin is at the feet).
export function applyBoyDepth(boy: DepthSprite & { y: number }): void {
  boy.setDepth(boyDepth(boy.y));
}
