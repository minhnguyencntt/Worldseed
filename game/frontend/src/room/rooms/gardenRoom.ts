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
    object('cottage-door', 'Cottage Door', 165, 55, 'The round wooden door of the cottage.', 'Nothing hides here.'),
    object('garden-gate', 'Garden Gate', 160, 170, 'A gate in the fence leading out to the road.', 'Nothing hides here.'),
  ],
  blocked: [
    // cottage roof, walls and the skyline behind it (the door cell in front stays free)
    { x: 0, y: 0, width: 320, height: 50 },
    // hedges and trees on the sides
    { x: 0, y: 0, width: 40, height: 180 },
    { x: 280, y: 0, width: 40, height: 180 },
    // flower bed and pond
    { x: 60, y: 90, width: 50, height: 30 },
    { x: 210, y: 100, width: 40, height: 30 },
    // fence either side of the gate
    { x: 40, y: 160, width: 90, height: 20 },
    { x: 190, y: 160, width: 90, height: 20 },
  ],
  spawn: { x: 165, y: 65 },
};
