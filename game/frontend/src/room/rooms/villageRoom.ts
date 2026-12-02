import type { BlockedArea, Point, Room } from '../types';
import { winterRoom } from './winterRoom';

/** A shop stall in the village: its tap area, and the walk target the boy goes to when it is tapped. */
export interface VillageStall {
  /** The shop this stall sells from (an id in SHOPS). */
  shopId: string;
  /** Tap area in room coordinates, at least 44x44 and not overlapping another stall's. */
  tap: BlockedArea;
  /** Where the boy walks to when the stall is tapped. */
  walk: Point;
}

export const villageStalls: VillageStall[] = [
  {
    shopId: 'hot-cocoa',
    tap: { x: 36, y: 46, width: 68, height: 48 },
    walk: { x: 70, y: 100 },
  },
  {
    shopId: 'skates-and-sleds',
    tap: { x: 216, y: 46, width: 68, height: 48 },
    walk: { x: 250, y: 100 },
  },
  {
    shopId: 'souvenirs',
    tap: { x: 36, y: 116, width: 68, height: 48 },
    walk: { x: 110, y: 140 },
  },
];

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
    // souvenir stall, bottom left
    { x: 40, y: 120, width: 60, height: 40 },
  ],
};
