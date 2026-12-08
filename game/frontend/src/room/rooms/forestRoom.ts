import type { Room, RoomObject } from '../types';
import { FALLEN_LANTERN_LINE } from '../interactions';

const object = (
  id: string,
  name: string,
  x: number,
  y: number,
  inspect: string,
  search: string,
): RoomObject => ({
  id,
  name,
  position: { x, y },
  inspect,
  search,
  loot: [],
});

/**
 * The Green Forest: one small walkable screen the size of its art (320x180). The path runs up the
 * middle from the trail at the bottom; trees and rocks on either side are blocked.
 */
export const forestRoom: Room = {
  id: 'forest-room',
  name: 'The Green Forest',
  width: 320,
  height: 180,
  spawn: { x: 160, y: 130 },
  objects: [
    // The seed bag on the grass left of the path, taken once into the backpack by a tap.
    object('seed-bag', 'Seed Bag', 130, 132, 'A small bag of seeds on the grass.', 'Nothing hides here.'),
    // The fallen lantern on the grass right of the path, by the trail.
    object('fallen-lantern', 'Fallen Lantern', 200, 128, FALLEN_LANTERN_LINE, 'Nothing hides here.'),
    // The trail back to the Home Garden, at the bottom of the path.
    object('trail', 'Trail', 160, 172, 'The trail back home.', 'Nothing hides here.'),
  ],
  blocked: [
    // tree line across the top of the forest
    { x: 0, y: 0, width: 320, height: 40 },
    // trees down both sides
    { x: 0, y: 40, width: 60, height: 60 },
    { x: 260, y: 40, width: 60, height: 60 },
    // tree trunks left and right
    { x: 28, y: 104, width: 18, height: 20 },
    { x: 258, y: 104, width: 20, height: 20 },
    // rocks left and right of the path
    { x: 92, y: 96, width: 16, height: 10 },
    { x: 178, y: 84, width: 12, height: 8 },
  ],
};
