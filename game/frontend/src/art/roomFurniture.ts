// Furniture pixel grids for the boys-room scene. Each grid is a palette-index grid
// (see src/lib/palette.ts) built from draw.ts helpers at the size in ROOM_ART_SIZES.
// Index 0 is the empty background.

import type { FrameArtSource } from './types';
import { createGrid, dither, fillRect, outlineRect, rampIndex, shadeLit, type Grid } from './draw';
import { TRANSPARENT_INDEX } from '../lib/gridToRgba';
import { ROOM_ART_SIZES } from './roomSizes';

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
  // Monitor frame fills the sprite; screen and brass base sit inset — outline and shadeLit last.
  fillRect(g, 0, 0, w, h, rampIndex('parchment', 2));
  const screenX = 3;
  const screenY = 3;
  const screenW = w - 6;
  const screenH = 16;
  fillRect(g, screenX, screenY, screenW, screenH, rampIndex('moon', 3));
  const neckX = 12;
  const neckY = 24;
  const neckW = 6;
  const neckH = 6;
  fillRect(g, neckX, neckY, neckW, neckH, rampIndex('brass', 2));
  const baseX = 6;
  const baseY = 30;
  const baseW = w - 12;
  const baseH = h - 30;
  fillRect(g, baseX, baseY, baseW, baseH, rampIndex('brass', 1));
  outlineRect(g, 0, 0, w, h, FURNITURE_OUTLINE);
  clearCorners(g);
  // 1 px inset body, then screen / neck / base so left/top stay lighter.
  shadeLit(g, 1, 1, w - 2, h - 2);
  shadeLit(g, screenX, screenY, screenW, screenH);
  shadeLit(g, neckX, neckY, neckW, neckH);
  shadeLit(g, baseX, baseY, baseW, baseH);
  return g;
}

function lampGrid(): Grid {
  const { width: w, height: h } = ROOM_ART_SIZES.lamp;
  const g = createGrid(w, h, 0);
  // Lamp body fills the sprite; shade, stem and inset base sit on top — outline and shadeLit last.
  fillRect(g, 0, 0, w, h, rampIndex('lamp', 3));
  const shadeH = 10;
  fillRect(g, 0, 0, w, shadeH, rampIndex('lamp', 4));
  const stemX = 7;
  const stemY = 10;
  const stemW = 2;
  const stemH = 12;
  fillRect(g, stemX, stemY, stemW, stemH, rampIndex('brass', 2));
  const baseX = 3;
  const baseY = 22;
  const baseW = 10;
  const baseH = h - 22;
  fillRect(g, baseX, baseY, baseW, baseH, rampIndex('wood', 2));
  outlineRect(g, 0, 0, w, h, FURNITURE_OUTLINE);
  clearCorners(g);
  // 1 px inset body, then shade and base so left/top stay lighter.
  shadeLit(g, 1, 1, w - 2, h - 2);
  shadeLit(g, 1, 1, w - 2, shadeH - 1);
  shadeLit(g, baseX, baseY, baseW, baseH - 1);
  return g;
}

function plantGrid(): Grid {
  const { width: w, height: h } = ROOM_ART_SIZES.plant;
  const g = createGrid(w, h, 0);
  // Foliage fills the sprite; pot sits inset so side columns stay one ramp — outline and shadeLit last.
  fillRect(g, 0, 0, w, h, rampIndex('moon', 2));
  const leavesX = 1;
  const leavesY = 5;
  const leavesW = w - 2;
  const leavesH = 12;
  fillRect(g, leavesX, leavesY, leavesW, leavesH, rampIndex('moon', 3));
  dither(g, 3, 13, 14, 7, rampIndex('moon', 3), rampIndex('moon', 2));
  const potX = 2;
  const potY = 22;
  const potW = w - 4;
  const potH = h - 22;
  fillRect(g, potX, potY, potW, potH, rampIndex('wood', 3));
  outlineRect(g, 0, 0, w, h, FURNITURE_OUTLINE);
  clearCorners(g);
  // 1 px inset body, then leaves and pot so left/top stay lighter.
  shadeLit(g, 1, 1, w - 2, h - 2);
  shadeLit(g, leavesX, leavesY, leavesW, leavesH);
  shadeLit(g, potX, potY, potW, potH - 1);
  return g;
}

function posterGrid(): Grid {
  const { width: w, height: h } = ROOM_ART_SIZES.poster;
  const g = createGrid(w, h, 0);
  // Parchment sheet with a plum figure and a brass title bar — outline and shadeLit last.
  fillRect(g, 0, 0, w, h, rampIndex('parchment', 4));
  const headX = 11;
  const headY = 6;
  const headW = 6;
  const headH = 5;
  fillRect(g, headX, headY, headW, headH, rampIndex('plum', 3));
  const bodyX = 8;
  const bodyY = 11;
  const bodyW = 12;
  const bodyH = 15;
  fillRect(g, bodyX, bodyY, bodyW, bodyH, rampIndex('plum', 3));
  const barX = 4;
  const barY = 29;
  const barW = 20;
  const barH = 3;
  fillRect(g, barX, barY, barW, barH, rampIndex('brass', 4));
  outlineRect(g, 0, 0, w, h, FURNITURE_OUTLINE);
  clearCorners(g);
  // 1 px inset paper, then figure and title bar so left/top stay lighter.
  shadeLit(g, 1, 1, w - 2, h - 2);
  shadeLit(g, headX, headY, headW, headH);
  shadeLit(g, bodyX, bodyY, bodyW, bodyH);
  shadeLit(g, barX, barY, barW, barH);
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
  // Wooden door body, two inset panels and a brass knob — outline, shadeLit, clearCorners (REQ-287).
  fillRect(g, 0, 0, w, h, rampIndex('wood', 3));
  const panelW = 30;
  const panelH = 30;
  const panelX = 5;
  const topPanelY = 6;
  const bottomPanelY = 44;
  fillRect(g, panelX, topPanelY, panelW, panelH, rampIndex('wood', 2));
  outlineRect(g, panelX, topPanelY, panelW, panelH, rampIndex('wood', 1));
  fillRect(g, panelX, bottomPanelY, panelW, panelH, rampIndex('wood', 2));
  outlineRect(g, panelX, bottomPanelY, panelW, panelH, rampIndex('wood', 1));
  fillRect(g, 31, 38, 3, 3, rampIndex('brass', 4));
  outlineRect(g, 0, 0, w, h, FURNITURE_OUTLINE);
  // 1 px inset body, then each panel so left/top stay lighter.
  shadeLit(g, 1, 1, w - 2, h - 2);
  shadeLit(g, panelX, topPanelY, panelW, panelH);
  shadeLit(g, panelX, bottomPanelY, panelW, panelH);
  clearCorners(g);
  return g;
}

function windowGrid(): Grid {
  const { width: w, height: h } = ROOM_ART_SIZES.window;
  const g = createGrid(w, h, 0);
  // Frame, four glass panes with a 1 px mullion, and a sill — shadeLit then clearCorners (REQ-286).
  outlineRect(g, 0, 0, w, h, FURNITURE_OUTLINE);
  fillRect(g, 1, 1, w - 2, h - 2, rampIndex('wood', 3));

  const frame = 4;
  const sillH = 2;
  const sillY = h - 1 - sillH;
  const glassX = 1 + frame;
  const glassY = 1 + frame;
  const glassW = w - 2 - 2 * frame;
  const glassH = sillY - glassY;
  const mullionX = glassX + Math.floor((glassW - 1) / 2);
  const mullionY = glassY + Math.floor((glassH - 1) / 2);
  const paneTL = { x: glassX, y: glassY, w: mullionX - glassX, h: mullionY - glassY };
  const paneTR = {
    x: mullionX + 1,
    y: glassY,
    w: glassX + glassW - (mullionX + 1),
    h: mullionY - glassY,
  };
  const paneBL = {
    x: glassX,
    y: mullionY + 1,
    w: mullionX - glassX,
    h: glassY + glassH - (mullionY + 1),
  };
  const paneBR = {
    x: mullionX + 1,
    y: mullionY + 1,
    w: glassX + glassW - (mullionX + 1),
    h: glassY + glassH - (mullionY + 1),
  };
  // Same cool moon ramp on all panes; TL starts one step lighter so shadeLit's
  // highlight (lightest glass) lands only in the top-left quadrant (REQ-286).
  const glassTL = rampIndex('moon', 3);
  const glass = rampIndex('moon', 2);
  fillRect(g, paneTL.x, paneTL.y, paneTL.w, paneTL.h, glassTL);
  fillRect(g, paneTR.x, paneTR.y, paneTR.w, paneTR.h, glass);
  fillRect(g, paneBL.x, paneBL.y, paneBL.w, paneBL.h, glass);
  fillRect(g, paneBR.x, paneBR.y, paneBR.w, paneBR.h, glass);

  fillRect(g, 1, sillY, w - 2, sillH, rampIndex('wood', 1));

  shadeLit(g, 1, 1, w - 2, h - 2);
  shadeLit(g, paneTL.x, paneTL.y, paneTL.w, paneTL.h);
  shadeLit(g, paneTR.x, paneTR.y, paneTR.w, paneTR.h);
  shadeLit(g, paneBL.x, paneBL.y, paneBL.w, paneBL.h);
  shadeLit(g, paneBR.x, paneBR.y, paneBR.w, paneBR.h);
  shadeLit(g, 1, sillY, w - 2, sillH);
  clearCorners(g);
  return g;
}

export const FURNITURE_SOURCES: FrameArtSource[] = [
  { id: 'room/desk', path: 'worlds/the-boys-room/room/desk.png', frames: [deskGrid()] },
  { id: 'room/computer', path: 'worlds/the-boys-room/room/computer.png', frames: [computerGrid()] },
  { id: 'room/lamp', path: 'worlds/the-boys-room/room/lamp.png', frames: [lampGrid()] },
  { id: 'room/plant', path: 'worlds/the-boys-room/room/plant.png', frames: [plantGrid()] },
  { id: 'room/poster', path: 'worlds/the-boys-room/room/poster.png', frames: [posterGrid()] },
  { id: 'room/bookshelf', path: 'worlds/the-boys-room/room/bookshelf.png', frames: [bookshelfGrid()] },
  { id: 'room/bed', path: 'worlds/the-boys-room/room/bed.png', frames: [bedGrid()] },
  { id: 'room/door', path: 'worlds/the-boys-room/room/door.png', frames: [doorGrid()] },
  { id: 'room/window', path: 'worlds/the-boys-room/room/window.png', frames: [windowGrid()] },
];
