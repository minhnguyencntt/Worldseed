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

/** Garden pixels of slack around the drawn hen, so a tap just beside it still counts. */
const HEN_MARGIN = 4;

/**
 * The garden pixels a tap may hit to mean "this hen": its drawn sprite frame, from the head down to
 * the feet. `anchor` is the hen's drawn position, the bottom-centre of its frame, and `size` is the
 * frame size. The area moves with the hen, so it follows wherever the hen is drawn.
 */
export function henHitArea(anchor: Point, size: Size): Rect {
  return {
    x: anchor.x - size.width / 2 - HEN_MARGIN,
    y: anchor.y - size.height - HEN_MARGIN,
    width: size.width + 2 * HEN_MARGIN,
    height: size.height + 2 * HEN_MARGIN,
  };
}

/** True when the garden point lies inside the hen's hit area (edges included). */
export function isHenTap(point: Point, anchor: Point, size: Size): boolean {
  const area = henHitArea(anchor, size);
  return (
    point.x >= area.x &&
    point.x <= area.x + area.width &&
    point.y >= area.y &&
    point.y <= area.y + area.height
  );
}
