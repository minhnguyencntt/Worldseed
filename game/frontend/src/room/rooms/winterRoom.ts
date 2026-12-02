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
    object('tree', 'Tree', 40, 60, 'A bare tree, its branches furred with snow.', 'Nothing hides here.'),
    object('snowman', 'Snowman', 240, 120, 'A snowman with a carrot nose and a scarf.', 'Nothing hides here.'),
    object('presents', 'Presents', 275, 150, 'A pile of wrapped presents under a red bow.', 'Nothing hides here.'),
  ],
  blocked: [
    // cottage walls and roof
    { x: 120, y: 0, width: 80, height: 100 },
    // trees, left and right
    { x: 30, y: 40, width: 20, height: 40 },
    { x: 280, y: 40, width: 20, height: 40 },
    // snowman
    { x: 225, y: 105, width: 30, height: 30 },
    // fence line across the front of the garden
    { x: 60, y: 160, width: 80, height: 12 },
    // pond
    { x: 120, y: 120, width: 30, height: 20 },
  ],
};
