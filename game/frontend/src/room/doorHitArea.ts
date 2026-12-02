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
 * artwork, from its top edge down to the wall base, measured from the door's position (its
 * base-centre point). Taps anywhere on the drawn door, and taps on its door cell, count.
 */
const DOOR_LEFT = 15; // door x minus this
const DOOR_RIGHT = 7; // door x plus this
const DOOR_TOP = 25; // door y minus this
const DOOR_BOTTOM = 5; // door y plus this

export function doorHitArea(door: Point): Rect {
  const x = door.x - DOOR_LEFT;
  const y = door.y - DOOR_TOP;
  return { x, y, width: DOOR_LEFT + DOOR_RIGHT, height: DOOR_TOP + DOOR_BOTTOM };
}

/** True when the room point lies inside the door's hit area (edges included). */
export function isDoorTap(point: Point, door: Point): boolean {
  const area = doorHitArea(door);
  return (
    point.x >= area.x &&
    point.x <= area.x + area.width &&
    point.y >= area.y &&
    point.y <= area.y + area.height
  );
}
