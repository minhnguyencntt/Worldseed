import type { Room } from '../types';

export const boysRoom: Room = {
  id: 'boys-room',
  name: "The Boy's Room",
  width: 320,
  height: 180,
  objects: [
    {
      id: 'bed',
      name: 'Bed',
      position: { x: 60, y: 70 },
      inspect: 'My old bed. Still warm.',
      search: 'You dig under the blanket and find something.',
      loot: [
        {
          id: 'bedroll',
          name: 'Bedroll',
          description: 'Soft and tightly rolled. Ready for the road.',
          icon: 'bedroll',
        },
      ],
    },
    {
      id: 'desk',
      name: 'Desk',
      position: { x: 240, y: 60 },
      inspect: 'Maps and scribbles cover the wood.',
      search: 'A drawer slides open with a squeak.',
      loot: [
        {
          id: 'old-map',
          name: 'Old Map',
          description: 'A faded map with a green mark far away.',
          icon: 'map',
        },
      ],
    },
    {
      id: 'chest',
      name: 'Toy Chest',
      position: { x: 250, y: 140 },
      inspect: 'A chest full of childhood treasures.',
      search: 'Nothing but dust and old marbles.',
      loot: [],
    },
    {
      id: 'window',
      name: 'Window',
      position: { x: 160, y: 20 },
      inspect: 'Golden light spills in. The world waits.',
      search: 'Just the sill. Nothing hides here.',
      loot: [],
    },
  ],
  blocked: [
    { x: 0, y: 0, width: 320, height: 40 },
    { x: 30, y: 50, width: 70, height: 50 },
    { x: 215, y: 45, width: 50, height: 30 },
    { x: 230, y: 125, width: 40, height: 30 },
  ],
};
