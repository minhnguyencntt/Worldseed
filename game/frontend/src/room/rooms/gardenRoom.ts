import type { Room, RoomObject } from '../types';

const object = (id: string, name: string, x: number, y: number, inspect: string, search: string): RoomObject => ({
  id,
  name,
  position: { x, y },
  inspect,
  search,
  loot: [],
});

export const gardenRoom: Room = {
  id: 'garden',
  name: 'The Garden',
  width: 320,
  height: 180,
  objects: [
    object('cottage-door', 'Cottage Door', 165, 95, 'The round wooden door of the cottage.', 'Nothing hides here.'),
    object('garden-gate', 'Garden Gate', 160, 170, 'A gate in the fence leading out to the road.', 'Nothing hides here.'),
    // Left of the hens, in the grass between the trunk and the washing line; the boy stands beside it.
    object('soil-patch', 'Soil Patch', 56, 104, 'An empty patch of soil, ready for a seed.', 'Nothing hides here.'),
  ],
  blocked: [
    // cottage roof, walls, chimney and the oak canopies behind it; wall base is y=100
    { x: 0, y: 0, width: 320, height: 100 },
    // oak trunks left and right
    { x: 0, y: 100, width: 40, height: 40 },
    { x: 265, y: 100, width: 55, height: 40 },
    // flower bed and washing line posts
    { x: 76, y: 110, width: 24, height: 30 },
    // Game Shell (well) and pond
    { x: 180, y: 110, width: 85, height: 30 },
    // roofed stone well right of the path (door and spawn stay clear at x<=175)
    { x: 215, y: 96, width: 50, height: 14 },
    // wheelbarrow with flowers and shovel, lower left
    { x: 40, y: 116, width: 36, height: 26 },
    // fence either side of the gate (gate gap x 140-175)
    { x: 0, y: 140, width: 140, height: 40 },
    { x: 175, y: 140, width: 145, height: 40 },
  ],
  spawn: { x: 165, y: 105 },
};
