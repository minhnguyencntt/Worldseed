export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The room pixels a tap may hit to mean "the cottage door": the drawn arched door in the garden
 * artwork, from its top edge down past the wall base to the step in front of it, measured from the
 * door's position (its base-centre point). Taps anywhere on the drawn door, its step, and its door
 * cell count; the path beside and below the step does not.
 */
const DOOR_LEFT = 15; // door x minus this
const DOOR_RIGHT = 10; // door x plus this (covers the whole door cell, 10 wide, from its left edge)
const DOOR_TOP = 25; // door y minus this
const DOOR_BOTTOM = 8; // door y plus this (wall base at +5, then the step)

export function doorHitArea(door: Point): Rect {
  const x = door.x - DOOR_LEFT;
  const y = door.y - DOOR_TOP;
  return { x, y, width: DOOR_LEFT + DOOR_RIGHT, height: DOOR_TOP + DOOR_BOTTOM };
}

/** True when the room point lies inside the rectangle (edges included). */
export function isInRect(point: Point, rect: Rect): boolean {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
  );
}

/** True when the room point lies inside the door's hit area (edges included). */
export function isDoorTap(point: Point, door: Point): boolean {
  return isInRect(point, doorHitArea(door));
}
