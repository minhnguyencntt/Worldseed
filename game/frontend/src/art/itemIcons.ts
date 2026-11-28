// Item icons for worlds/the-boys-room: six 16x16 inventory icons built from draw.ts helpers.
// Each grid is a palette-index grid (see src/lib/palette.ts); index 0 is the background.

import type { FrameArtSource } from './types';
import { createGrid, fillRect, outlineRect, rampIndex, shadeLit, type Grid } from './draw';
import { TRANSPARENT_INDEX } from '../lib/gridToRgba';

export const ITEM_ICON_SIZE = 16;
const ITEM_OUTLINE = rampIndex('hoodie', 0);

/** Keep the 4 icon corners transparent so the opaque outline ring does not fill them. */
function clearIconCorners(g: Grid): void {
  const last = ITEM_ICON_SIZE - 1;
  for (const [y, x] of [
    [0, 0],
    [0, last],
    [last, 0],
    [last, last],
  ]) {
    g[y][x] = TRANSPARENT_INDEX;
  }
}

function finishIcon(g: Grid): Grid {
  outlineRect(g, 0, 0, ITEM_ICON_SIZE, ITEM_ICON_SIZE, ITEM_OUTLINE);
  shadeLit(g, 1, 1, ITEM_ICON_SIZE - 2, ITEM_ICON_SIZE - 2);
  clearIconCorners(g);
  return g;
}

// Old key: brass body with ring, shaft and teeth using steps 2|3|4.
function oldKeyGrid(): Grid {
  const g = createGrid(ITEM_ICON_SIZE, ITEM_ICON_SIZE, 0);
  fillRect(g, 1, 1, ITEM_ICON_SIZE - 2, ITEM_ICON_SIZE - 2, rampIndex('brass', 3));
  fillRect(g, 4, 2, 8, 6, rampIndex('brass', 4));
  fillRect(g, 6, 4, 4, 3, rampIndex('brass', 2));
  fillRect(g, 7, 9, 2, 5, rampIndex('brass', 3));
  fillRect(g, 10, 11, 3, 2, rampIndex('brass', 2));
  fillRect(g, 10, 13, 3, 1, rampIndex('brass', 4));
  return finishIcon(g);
}

// Note: parchment sheet with darker text lines using steps 2|3|4.
function noteGrid(): Grid {
  const g = createGrid(ITEM_ICON_SIZE, ITEM_ICON_SIZE, 0);
  fillRect(g, 1, 1, ITEM_ICON_SIZE - 2, ITEM_ICON_SIZE - 2, rampIndex('parchment', 3));
  fillRect(g, 3, 2, 10, 2, rampIndex('parchment', 4));
  fillRect(g, 4, 6, 8, 1, rampIndex('parchment', 2));
  fillRect(g, 4, 9, 8, 1, rampIndex('parchment', 2));
  fillRect(g, 4, 12, 6, 1, rampIndex('parchment', 4));
  return finishIcon(g);
}

// Book: plum cover with lighter page edge using steps 2|3|4.
function bookGrid(): Grid {
  const g = createGrid(ITEM_ICON_SIZE, ITEM_ICON_SIZE, 0);
  fillRect(g, 1, 1, ITEM_ICON_SIZE - 2, ITEM_ICON_SIZE - 2, rampIndex('plum', 3));
  fillRect(g, 2, 2, 2, ITEM_ICON_SIZE - 4, rampIndex('plum', 2));
  fillRect(g, 11, 3, 3, 10, rampIndex('plum', 4));
  fillRect(g, 4, 4, 6, 8, rampIndex('plum', 4));
  fillRect(g, 5, 6, 4, 1, rampIndex('plum', 2));
  return finishIcon(g);
}

// Coin: brass disc fill using steps 2|3|4.
function coinGrid(): Grid {
  const g = createGrid(ITEM_ICON_SIZE, ITEM_ICON_SIZE, 0);
  fillRect(g, 1, 1, ITEM_ICON_SIZE - 2, ITEM_ICON_SIZE - 2, rampIndex('brass', 3));
  fillRect(g, 4, 4, 8, 8, rampIndex('brass', 4));
  fillRect(g, 6, 6, 4, 4, rampIndex('brass', 2));
  fillRect(g, 3, 3, 2, 2, rampIndex('brass', 4));
  return finishIcon(g);
}

// Flashlight: moon-ramp body and head using steps 2|3|4.
function flashlightGrid(): Grid {
  const g = createGrid(ITEM_ICON_SIZE, ITEM_ICON_SIZE, 0);
  fillRect(g, 1, 1, ITEM_ICON_SIZE - 2, ITEM_ICON_SIZE - 2, rampIndex('moon', 3));
  fillRect(g, 2, 6, 8, 4, rampIndex('moon', 2));
  fillRect(g, 3, 7, 6, 1, rampIndex('moon', 4));
  fillRect(g, 10, 4, 4, 8, rampIndex('moon', 4));
  fillRect(g, 12, 5, 2, 6, rampIndex('moon', 2));
  return finishIcon(g);
}

// Photo: parchment frame with moon picture and hoodie figure using steps 2|3|4.
function photoGrid(): Grid {
  const g = createGrid(ITEM_ICON_SIZE, ITEM_ICON_SIZE, 0);
  fillRect(g, 1, 1, ITEM_ICON_SIZE - 2, ITEM_ICON_SIZE - 2, rampIndex('parchment', 3));
  fillRect(g, 2, 2, ITEM_ICON_SIZE - 4, 2, rampIndex('parchment', 4));
  fillRect(g, 3, 4, 10, 8, rampIndex('parchment', 2));
  fillRect(g, 5, 5, 6, 2, rampIndex('parchment', 4));
  fillRect(g, 4, 8, 8, 4, rampIndex('parchment', 2));
  return finishIcon(g);
}

export const ITEM_SOURCES: FrameArtSource[] = [
  { id: 'item/old-key', path: 'worlds/the-boys-room/items/old-key.png', frames: [oldKeyGrid()] },
  { id: 'item/note', path: 'worlds/the-boys-room/items/note.png', frames: [noteGrid()] },
  { id: 'item/book', path: 'worlds/the-boys-room/items/book.png', frames: [bookGrid()] },
  { id: 'item/coin', path: 'worlds/the-boys-room/items/coin.png', frames: [coinGrid()] },
  { id: 'item/flashlight', path: 'worlds/the-boys-room/items/flashlight.png', frames: [flashlightGrid()] },
  { id: 'item/photo', path: 'worlds/the-boys-room/items/photo.png', frames: [photoGrid()] },
];
