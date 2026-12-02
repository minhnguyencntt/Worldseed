import type { Room, RoomObject } from '../types';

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

export const winterRoom: Room = {
  id: 'winter-room',
  name: 'The Winter Garden',
  width: 320,
  height: 180,
  spawn: { x: 160, y: 150 },
  objects: [
    object(
      'door',
      'Cottage Door',
      160,
      95,
      'The round wooden door of the cottage, rimed with frost.',
      'Nothing hides here.',
    ),
    // The decorated Christmas tree, left of the cottage (its trunk and base are blocked below).
    object('tree', 'Tree', 65, 80, 'A little Christmas tree, hung with bright baubles and a star.', 'Nothing hides here.'),
    object('snowman', 'Snowman', 258, 122, 'A snowman with a carrot nose and a scarf.', 'Nothing hides here.'),
    object('presents', 'Presents', 80, 128, 'A pile of wrapped presents under a red bow.', 'Nothing hides here.'),
  ],
  blocked: [
    // cottage walls and roof
    { x: 120, y: 0, width: 80, height: 100 },
    // bare snowy trees, left and right
    { x: 30, y: 40, width: 20, height: 40 },
    { x: 280, y: 40, width: 20, height: 40 },
    // Christmas tree trunk and base
    { x: 56, y: 62, width: 20, height: 36 },
    // snowman
    { x: 244, y: 106, width: 28, height: 32 },
    // fence line across the front of the garden
    { x: 60, y: 160, width: 80, height: 12 },
    // frozen pond, right of the path
    { x: 222, y: 126, width: 44, height: 22 },
  ],
};
