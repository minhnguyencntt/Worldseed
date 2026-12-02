import type { Room } from '../types';
import { winterRoom } from './winterRoom';

export const villageRoom: Room = {
  id: 'village',
  name: 'The Village',
  width: 320,
  height: 180,
  spawn: { x: 160, y: 130 },
  objects: [
    {
      id: 'well',
      name: 'Well',
      position: { x: 160, y: 70 },
      inspect: 'A stone well with a wooden roof and a bucket on a rope.',
      search: 'Nothing hides here.',
      loot: [],
    },
    {
      id: 'winter-gate',
      name: 'Winter Gate',
      position: { x: 300, y: 100 },
      inspect: 'A frost-rimed wooden gate. Beyond it, the winter garden glows.',
      search: 'Nothing hides here.',
      loot: [],
      target: winterRoom.id,
    },
  ],
  blocked: [
    // village wall along the top edge
    { x: 0, y: 0, width: 320, height: 30 },
    // houses, left and right
    { x: 40, y: 50, width: 60, height: 40 },
    { x: 220, y: 50, width: 60, height: 40 },
  ],
};
