// Furniture pixel grids for the boys-room scene. Each grid is a palette-index grid
// (see src/lib/palette.ts) built from draw.ts helpers at the size in ROOM_ART_SIZES.
// Index 0 is the empty background.

import type { ArtSource } from './sources';
import { createGrid, dither, fillRect, outlineRect, rampIndex, shadeLit, type Grid } from './draw';
import { TRANSPARENT_INDEX } from '../lib/gridToRgba';
import { ROOM_ART_SIZES } from './roomSizes';

const OUTLINE = rampIndex('indigo', 0);
const FURNITURE_OUTLINE = rampIndex('hoodie', 0);

/** Keep the 4 sprite corners transparent so the opaque outline ring does not fill them (REQ-284). */
function clearCorners(g: Grid): void {
  const h = g.length;
  const w = g[0].length;
  g[0][0] = TRANSPARENT_INDEX;
  g[0][w - 1] = TRANSPARENT_INDEX;
  g[h - 1][0] = TRANSPARENT_INDEX;
  g[h - 1][w - 1] = TRANSPARENT_INDEX;
}

function deskGrid(): Grid {
  const { width: w, height: h } = ROOM_ART_SIZES.desk;
  const g = createGrid(w, h, 0);
  // Top surface, drawer block with handles, then legs — outline and shadeLit last.
  const topX = 0;
  const topY = 0;
  const topW = w;
  const topH = 6;
  fillRect(g, topX, topY, topW, topH, rampIndex('wood', 4));

  const drawerX = 1;
  const drawerY = 6;
  const drawerW = w - 2;
  const drawerH = 18;
  fillRect(g, drawerX, drawerY, drawerW, drawerH, rampIndex('wood', 3));
  // Two drawer fronts: vertical seam and brass handles.
  fillRect(g, Math.floor(w / 2) - 1, drawerY + 1, 2, drawerH - 2, rampIndex('wood', 1));
  fillRect(g, 16, 12, 10, 2, rampIndex('brass', 3));
  fillRect(g, w - 26, 12, 10, 2, rampIndex('brass', 3));
  fillRect(g, 16, 20, 10, 2, rampIndex('brass', 3));
  fillRect(g, w - 26, 20, 10, 2, rampIndex('brass', 3));

  const legW = 4;
  const legY = 24;
  const legH = h - 24;
  const leftLegX = 4;
  const rightLegX = w - 8;
  fillRect(g, leftLegX, legY, legW, legH, rampIndex('wood', 1));
  fillRect(g, rightLegX, legY, legW, legH, rampIndex('wood', 1));

  outlineRect(g, 0, 0, w, h, FURNITURE_OUTLINE);
  clearCorners(g);
  // Inset top surface so shadeLit does not lighten the outline ring (REQ-284).
  shadeLit(g, topX + 1, topY + 1, topW - 2, topH - 1);
  shadeLit(g, drawerX, drawerY, drawerW, drawerH);
  shadeLit(g, leftLegX, legY, legW, legH);
  shadeLit(g, rightLegX, legY, legW, legH);
  return g;
}

function computerGrid(): Grid {
  const { width: w, height: h } = ROOM_ART_SIZES.computer;
  const g = createGrid(w, h, 0);
  // Monitor body with screen, neck and base.
  fillRect(g, 0, 0, w, 24, rampIndex('parchment', 2));
  outlineRect(g, 0, 0, w, 24, OUTLINE);
  fillRect(g, 3, 3, w - 6, 16, rampIndex('moon', 3));
  shadeLit(g, 3, 3, w - 6, 16);
  fillRect(g, 12, 24, 6, 6, rampIndex('brass', 1));
  fillRect(g, 6, 30, w - 12, h - 30, rampIndex('brass', 1));
  return g;
}

function lampGrid(): Grid {
  const { width: w, height: h } = ROOM_ART_SIZES.lamp;
  const g = createGrid(w, h, 0);
  // Shade on top 10 rows, stem, then a wooden base.
  fillRect(g, 0, 0, w, 10, rampIndex('lamp', 4));
  shadeLit(g, 0, 0, w, 10);
  outlineRect(g, 0, 0, w, 10, OUTLINE);
  fillRect(g, 7, 10, 2, 12, rampIndex('brass', 2));
  fillRect(g, 3, 22, 10, 4, rampIndex('wood', 2));
  outlineRect(g, 3, 22, 10, 4, OUTLINE);
  shadeLit(g, 3, 22, 10, 4);
  return g;
}

function plantGrid(): Grid {
  const { width: w, height: h } = ROOM_ART_SIZES.plant;
  const g = createGrid(w, h, 0);
  // Foliage: moon 2 and moon 3 blocks with a dithered band between them.
  fillRect(g, 3, 1, 14, 14, rampIndex('moon', 2));
  fillRect(g, 1, 5, 18, 12, rampIndex('moon', 3));
  dither(g, 3, 13, 14, 7, rampIndex('moon', 3), rampIndex('moon', 2));
  shadeLit(g, 1, 5, 18, 12);
  // Pot.
  fillRect(g, 5, 22, 10, h - 22, rampIndex('wood', 3));
  outlineRect(g, 5, 22, 10, h - 22, OUTLINE);
  shadeLit(g, 5, 22, 10, h - 22);
  return g;
}

function posterGrid(): Grid {
  const { width: w, height: h } = ROOM_ART_SIZES.poster;
  const g = createGrid(w, h, 0);
  // Parchment sheet with a plum figure and a brass title bar.
  fillRect(g, 0, 0, w, h, rampIndex('parchment', 4));
  shadeLit(g, 0, 0, w, h);
  outlineRect(g, 0, 0, w, h, rampIndex('wood', 1));
  fillRect(g, 11, 6, 6, 5, rampIndex('plum', 3)); // head
  fillRect(g, 8, 11, 12, 15, rampIndex('plum', 3)); // body
  fillRect(g, 4, 29, 20, 3, rampIndex('brass', 4)); // title bar
  return g;
}

function bookshelfGrid(): Grid {
  const { width: w, height: h } = ROOM_ART_SIZES.bookshelf;
  const g = createGrid(w, h, 0);
  // Wooden frame, horizontal shelf planks, then rows of books — outline and shadeLit last.
  fillRect(g, 0, 0, w, h, rampIndex('wood', 3));
  const plankH = 3;
  const planks = [30, 60, 90];
  for (const plankY of planks) {
    fillRect(g, 1, plankY, w - 2, plankH, rampIndex('wood', 4));
  }
  // Books: varied PALETTE ramps and heights, resting on each plank.
  const bookColours = [
    rampIndex('plum', 3),
    rampIndex('hoodie', 3),
    rampIndex('lamp', 3),
    rampIndex('moon', 3),
    rampIndex('brass', 3),
  ];
  const bookHeights = [14, 16, 12, 15, 13, 16, 12, 14, 15, 13, 16];
  for (const plankY of planks) {
    bookHeights.forEach((bh, i) => {
      const x = 2 + i * 4;
      const topRow = plankY - bh;
      if (topRow < 1) return;
      fillRect(g, x, topRow, 3, bh, bookColours[i % bookColours.length]);
    });
  }
  outlineRect(g, 0, 0, w, h, FURNITURE_OUTLINE);
  clearCorners(g);
  // 1 px inset body, then each plank — left/top stay lighter after the outline.
  shadeLit(g, 1, 1, w - 2, h - 2);
  for (const plankY of planks) {
    shadeLit(g, 1, plankY, w - 2, plankH);
  }
  return g;
}

function bedGrid(): Grid {
  const { width: w, height: h } = ROOM_ART_SIZES.bed;
  const g = createGrid(w, h, 0);
  // Wooden frame, parchment mattress, pillow and hoodie blanket — distinct ramps, then lit.
  fillRect(g, 0, 0, w, h, rampIndex('wood', 3));
  fillRect(g, 4, 3, w - 8, h - 6, rampIndex('parchment', 3));
  const pillowX = 8;
  const pillowY = 4;
  const pillowW = 28;
  const pillowH = 10;
  fillRect(g, pillowX, pillowY, pillowW, pillowH, rampIndex('parchment', 5));
  const blanketX = 4;
  const blanketY = 16;
  const blanketW = w - 8;
  const blanketH = h - 20;
  fillRect(g, blanketX, blanketY, blanketW, blanketH, rampIndex('hoodie', 3));
  outlineRect(g, 0, 0, w, h, FURNITURE_OUTLINE);
  clearCorners(g);
  // 1 px inset body, then pillow and blanket — left/top stay lighter after the outline.
  shadeLit(g, 1, 1, w - 2, h - 2);
  shadeLit(g, pillowX, pillowY, pillowW, pillowH);
  shadeLit(g, blanketX, blanketY, blanketW, blanketH);
  return g;
}

function doorGrid(): Grid {
  const { width: w, height: h } = ROOM_ART_SIZES.door;
  const g = createGrid(w, h, 0);
  // Wooden door with two inset panels, a brass knob and a light strip underneath.
  fillRect(g, 0, 0, w, h, rampIndex('wood', 3));
  shadeLit(g, 0, 0, w, h);
  outlineRect(g, 5, 6, 30, 30, rampIndex('wood', 1));
  outlineRect(g, 5, 44, 30, 30, rampIndex('wood', 1));
  fillRect(g, 31, 38, 3, 3, rampIndex('brass', 4));
  outlineRect(g, 0, 0, w, h, OUTLINE);
  shadeLit(g, 1, 1, w - 2, h - 2);
  fillRect(g, 0, h - 1, w, 1, rampIndex('lamp', 5));
  return g;
}

export const FURNITURE_SOURCES: ArtSource[] = [
  { id: 'room/desk', path: 'worlds/the-boys-room/room/desk.png', frames: [deskGrid()] },
  { id: 'room/computer', path: 'worlds/the-boys-room/room/computer.png', frames: [computerGrid()] },
  { id: 'room/lamp', path: 'worlds/the-boys-room/room/lamp.png', frames: [lampGrid()] },
  { id: 'room/plant', path: 'worlds/the-boys-room/room/plant.png', frames: [plantGrid()] },
  { id: 'room/poster', path: 'worlds/the-boys-room/room/poster.png', frames: [posterGrid()] },
  { id: 'room/bookshelf', path: 'worlds/the-boys-room/room/bookshelf.png', frames: [bookshelfGrid()] },
  { id: 'room/bed', path: 'worlds/the-boys-room/room/bed.png', frames: [bedGrid()] },
  { id: 'room/door', path: 'worlds/the-boys-room/room/door.png', frames: [doorGrid()] },
];
