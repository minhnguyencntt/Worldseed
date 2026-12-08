import type { Point, Rect } from './neighbourHitArea';

/**
 * The ranger's tap square is 44 x 44 px: the touch-target minimum. The forest art is shown at 1 CSS px per
 * room px or more on a phone, so it is at least 44 CSS px across there too.
 */
export const RANGER_TAP_SIZE = 44;
/** Room pixels from the ranger's feet up to the bottom edge of the tap square: clear of the feet and the ground below. */
const RANGER_TAP_BOTTOM_GAP = 2;

/**
 * The forest pixels a tap may hit to mean "the ranger": a square centred on his drawn frame, from the
 * waist-level area down to just above his feet. `anchor` is the ranger's drawn position, the bottom-centre
 * of his frame. The square moves with him.
 */
export function rangerHitArea(anchor: Point): Rect {
  return {
    x: anchor.x - RANGER_TAP_SIZE / 2,
    y: anchor.y - RANGER_TAP_BOTTOM_GAP - RANGER_TAP_SIZE,
    width: RANGER_TAP_SIZE,
    height: RANGER_TAP_SIZE,
  };
}

/** True when the forest point lies inside the ranger's tap square (edges included). */
export function isRangerTap(point: Point, anchor: Point): boolean {
  const area = rangerHitArea(anchor);
  return (
    point.x >= area.x &&
    point.x <= area.x + area.width &&
    point.y >= area.y &&
    point.y <= area.y + area.height
  );
}
