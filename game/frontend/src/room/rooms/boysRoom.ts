import type { Point, Room } from '../types';
import { buildGrid, CELL_SIZE } from '../walkController';
import { isFree } from '../pathfinding';
import { createItem, MAP_ITEM } from '../items';

export const boysRoom: Room = {
  id: 'boys-room',
  name: "The Boy's Room",
  width: 320,
  height: 180,
  objects: [
    {
      id: 'bookshelf',
      name: 'Bookshelf',
      position: { x: 60, y: 40 },
      inspect: 'Wall shelves packed with books, jars, plants, a crystal and a tiny dragon figurine.',
      inspectEmpty: 'Wall shelves with bare gaps between the books, jars, plants, a crystal and a tiny dragon figurine.',
      search: 'Behind a row of books you find a folded letter and a worn old book.',
      loot: [
        {
          id: 'letter',
          name: 'Letter',
          description: 'A sealed letter with a green sprout stamped in the wax.',
          icon: 'letter',
        },
        {
          id: 'old-book',
          name: 'Old Book',
          description: 'A cracked leather book of tales about the Known world.',
          icon: 'old-book',
        },
      ],
    },
    {
      id: 'window',
      name: 'Window',
      position: { x: 160, y: 25 },
      inspect: 'An arched window. Golden daylight spills across the wooden floor.',
      search: 'Just the stone sill and a little dust. Nothing hides here.',
      loot: [],
      open: {
        line: 'I opened the window. Look at all those birds!',
      },
    },
    {
      id: 'pot',
      name: 'Flower Pot',
      position: { x: 116, y: 80 },
      inspect: 'A clay flower pot by the window, its soil dark and soft.',
      search: 'Only soft soil in the pot. Nothing hides in it.',
      loot: [],
    },
    {
      id: 'wardrobe',
      name: 'Wardrobe',
      position: { x: 270, y: 50 },
      inspect: 'An open wardrobe with clothes hanging inside.',
      inspectEmpty: 'An open wardrobe with bare hooks along its rail.',
      search: 'Behind the clothes you find a travel cloak and a wooden practice sword.',
      searchEmpty: 'Only bare hooks and a few loose threads remain in the wardrobe.',
      loot: [
        {
          id: 'travel-cloak',
          name: 'Travel Cloak',
          description: 'A warm green-brown cloak made for long roads.',
          icon: 'travel-cloak',
        },
        {
          id: 'wooden-practice-sword',
          name: 'Wooden Practice Sword',
          description: 'A blunt oak sword, worn smooth from practice.',
          icon: 'wooden-practice-sword',
        },
      ],
    },
    {
      id: 'bed',
      name: 'Bed',
      position: { x: 50, y: 100 },
      inspect: 'My patchwork bed. Still warm.',
      search: 'You dig under the blanket and find a few coins.',
      loot: [
        {
          id: 'coins',
          name: 'Coins',
          description: 'A small handful of copper and silver coins.',
          icon: 'coins',
          coins: 3,
        },
      ],
      lookUnder: {
        item: MAP_ITEM,
        line: 'A folded map is tucked under the bed frame.',
        emptyLine: 'Nothing else is tucked under the bed.',
      },
    },
    {
      id: 'pillow',
      name: 'Pillow',
      position: { x: 35, y: 90 },
      inspect: 'A lumpy pillow. Something crinkles inside.',
      search: 'Tucked in the pillowcase is a stash of coins.',
      loot: [
        {
          id: 'coins',
          name: 'Coins',
          description: 'A small handful of copper and silver coins.',
          icon: 'coins',
          coins: 2,
        },
      ],
    },
    {
      id: 'table',
      name: 'Table',
      position: { x: 240, y: 110 },
      inspect:
        'A sturdy table. A retro handheld Game Shell glows soft green, sprouts growing from its top.',
      search: 'You find the Game Shell, an open journal, a feather quill and a small old key.',
      loot: [
        {
          id: 'game-shell',
          name: 'Game Shell',
          description: 'A retro handheld console with a cyan-emerald glow and tiny green sprouts.',
          icon: 'game-shell',
        },
        {
          id: 'journal',
          name: 'Journal',
          description: 'A leather-bound journal to record the journey.',
          icon: 'journal',
        },
        {
          id: 'quill',
          name: 'Quill',
          description: 'A feather quill, ready to write.',
          icon: 'quill',
        },
        {
          id: 'old-key',
          name: 'Old Key',
          description: 'A small old key with a worn brass bow.',
          icon: 'old-key',
        },
      ],
    },
    {
      id: 'map',
      name: 'Map',
      position: { x: 200, y: 30 },
      inspect: 'A map of the Known world. A green mark glows far away.',
      search: 'You trace the roads with a finger. Nothing hidden behind it.',
      loot: [],
    },
    {
      id: 'door',
      name: 'Door',
      position: { x: 160, y: 170 },
      inspect: 'A heavy wooden door. Beyond it, the road.',
      search: 'The door is solid. Nothing is hidden in its wood.',
      loot: [],
    },
    {
      id: 'backpack',
      name: 'Backpack',
      position: { x: 110, y: 150 },
      inspect: 'My packed explorer backpack with a bedroll, boots and a walking staff.',
      inspectEmpty: 'My explorer backpack with a bedroll, boots and a walking staff. Nothing else is in it.',
      search: 'I found a seed tucked in a side pocket, under the bedroll.',
      searchEmpty: 'The backpack is empty now. Nothing else to take.',
      loot: [createItem('seed')],
      lootOnSearch: true,
    },
  ],
  blocked: [
    { x: 0, y: 0, width: 320, height: 40 },
    { x: 20, y: 80, width: 60, height: 40 },
    { x: 250, y: 30, width: 40, height: 40 },
    { x: 220, y: 100, width: 40, height: 25 },
    { x: 95, y: 140, width: 30, height: 25 },
    // The flower pot's base: the boy stands in front of it, not in it.
    { x: 104, y: 90, width: 24, height: 10 },
  ],
};

/**
 * Where the boy stops for the door: the centre of a free cell in front of the
 * door prop (at or below its blocked area), so his feet are not on the door.
 */
export function doorWalkTarget(room: Room): Point {
  const door = room.objects.find((o) => o.id === 'door');
  if (!door) throw new Error('room has no door');
  const grid = buildGrid(room);
  const col = Math.floor(door.position.x / CELL_SIZE);
  const maxRow = Math.floor((room.height - 1) / CELL_SIZE);
  for (let row = Math.floor(door.position.y / CELL_SIZE); row <= maxRow; row++) {
    if (isFree(grid, { x: col, y: row })) {
      return { x: col * CELL_SIZE + CELL_SIZE / 2, y: row * CELL_SIZE + CELL_SIZE / 2 };
    }
  }
  return { ...door.position };
}
