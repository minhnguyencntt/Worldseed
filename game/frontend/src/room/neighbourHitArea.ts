export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Garden pixels of slack around the drawn neighbour: 8 on each side and on top. The 32 px sprite
 * becomes a 48 px tap area, so at the smallest phone zoom it is still at least 44 CSS px across.
 */
const NEIGHBOUR_MARGIN = 8;

/**
 * The garden pixels a tap may hit to mean "the neighbour": her drawn sprite frame, from the head down
 * to the feet, with a margin. `anchor` is the neighbour's drawn position, the bottom-centre of her frame,
 * and `size` is the frame size. The area moves with her, so it follows wherever she is drawn.
 */
export function neighbourHitArea(anchor: Point, size: Size): Rect {
  return {
    x: anchor.x - size.width / 2 - NEIGHBOUR_MARGIN,
    y: anchor.y - size.height - NEIGHBOUR_MARGIN,
    width: size.width + 2 * NEIGHBOUR_MARGIN,
    height: size.height + 2 * NEIGHBOUR_MARGIN,
  };
}

/** True when the garden point lies inside the neighbour's hit area (edges included). */
export function isNeighbourTap(point: Point, anchor: Point, size: Size): boolean {
  const area = neighbourHitArea(anchor, size);
  return (
    point.x >= area.x &&
    point.x <= area.x + area.width &&
    point.y >= area.y &&
    point.y <= area.y + area.height
  );
}
