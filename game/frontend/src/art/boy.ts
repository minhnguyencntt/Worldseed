// Boy character art for worlds/the-boys-room: portrait grid built with the helpers in ./draw.
// Each grid is row-major palette indices (see src/lib/palette.ts).

import type { ArtSource } from './types';
import { createGrid, fillRect, outlineRect, rampIndex, shadeRect, type Grid } from './draw';

const PORTRAIT_SIZE = 32;

export function boyPortraitGrid(): Grid {
  const grid = createGrid(PORTRAIT_SIZE, PORTRAIT_SIZE, 0);

  // Face: a parchment block in the middle of the portrait.
  shadeRect(grid, 9, 6, 14, 18, 'parchment', 3, 4);

  // Hair: wood across the top rows, drawn over the top of the face as a fringe.
  shadeRect(grid, 7, 0, 18, 8, 'wood', 1, 2);

  // Eyes: two indigo 2x2 blocks.
  fillRect(grid, 12, 13, 2, 2, rampIndex('indigo', 1));
  fillRect(grid, 18, 13, 2, 2, rampIndex('indigo', 1));

  // Hoodie collar: the bottom eight rows.
  shadeRect(grid, 4, 24, 24, 8, 'hoodie', 3, 2);

  // Outline around the face.
  outlineRect(grid, 9, 6, 14, 18, rampIndex('indigo', 1));

  return grid;
}

export const BOY_PORTRAIT_SOURCE: ArtSource = {
  id: 'character:boy-portrait',
  path: 'worlds/the-boys-room/characters/boy-portrait.png',
  frames: [boyPortraitGrid()],
};

// Boy sheet: 14 frames of 32 wide by 48 tall. Frames 0-3 idle, 4-9 walk, 10-13 interact.
const SHEET_W = 32;
const SHEET_H = 48;
const OUTLINE = rampIndex('indigo', 0);

export type BoyPose = 'idle' | 'walk' | 'interact';

// Leg swing in pixels for walk phases 0 and 2. Phases 1 and 3 are the passing poses.
export const WALK_STRIDE = 2;

// Pixels the body rises on walk phase 1.
export const WALK_BOB = 1;

// Leg and arm rows of the portrait-sized walk grid (0..31, so each index is a row of
// boyPortraitGrid). The portrait art itself is a head, so these bands are the leg and
// sleeve rows of the walk poses, painted with the sheet's moon trouser and hoodie sleeve.
export const BOY_LEG_ROWS: number[] = [22, 23, 24, 25, 26, 27, 28];
export const BOY_ARM_ROWS: number[] = [13, 14, 15, 16, 17, 18, 19];

const LEFT_LEG_X = 10;
const RIGHT_LEG_X = 17;
const LEG_W = 5;
const LEFT_ARM_X = 4;
const RIGHT_ARM_X = 24;
const ARM_W = 4;
const TROUSER = rampIndex('moon', 1);
const SLEEVE = rampIndex('hoodie', 3);

const LEG_CYCLE = [WALK_STRIDE, 0, -WALK_STRIDE, 0] as const;

export function walkOffsets(phase: 0 | 1 | 2 | 3): {
  legLeft: number;
  legRight: number;
  armLeft: number;
  armRight: number;
  bob: number;
} {
  const legLeft = LEG_CYCLE[phase];
  return {
    legLeft,
    legRight: -legLeft,
    armLeft: -legLeft,
    armRight: legLeft,
    bob: phase === 1 ? WALK_BOB : 0,
  };
}

// Upper-body offset (in pixels) over a 4-step idle breathing cycle. Every step differs from the
// step two before it, so idle frames 0 and 2 are distinct poses rather than duplicates.
const BREATH = [0, 1, 2, 1];

// Portrait-sized left-facing walk pose. Head and torso lift by bob; legs and arms stay on
// their rows and swing in opposite directions.
function walkLeftFrame(phase: 0 | 1 | 2 | 3): Grid {
  const grid = createGrid(PORTRAIT_SIZE, PORTRAIT_SIZE, 0);
  const o = walkOffsets(phase);
  const bob = o.bob;

  shadeRect(grid, 10, 1 - bob, 12, 8, 'parchment', 5, 3);
  fillRect(grid, 10, 1 - bob, 12, 3, rampIndex('wood', 1));
  fillRect(grid, 13, 5 - bob, 2, 2, OUTLINE);
  fillRect(grid, 18, 5 - bob, 2, 2, OUTLINE);
  outlineRect(grid, 10, 1 - bob, 12, 8, OUTLINE);

  shadeRect(grid, 8, 9 - bob, 16, 13, 'hoodie', 3, 1);
  fillRect(grid, 11, 9 - bob, 10, 2, rampIndex('hoodie', 4));
  outlineRect(grid, 8, 9 - bob, 16, 13, OUTLINE);

  for (const y of BOY_LEG_ROWS) {
    fillRect(grid, LEFT_LEG_X + o.legLeft, y, LEG_W, 1, TROUSER);
    fillRect(grid, RIGHT_LEG_X + o.legRight, y, LEG_W, 1, TROUSER);
  }
  outlineRect(grid, LEFT_LEG_X + o.legLeft, BOY_LEG_ROWS[0], LEG_W, BOY_LEG_ROWS.length, OUTLINE);
  outlineRect(grid, RIGHT_LEG_X + o.legRight, BOY_LEG_ROWS[0], LEG_W, BOY_LEG_ROWS.length, OUTLINE);
  fillRect(grid, LEFT_LEG_X + o.legLeft - 1, 29, LEG_W + 1, 2, rampIndex('wood', 1));
  fillRect(grid, RIGHT_LEG_X + o.legRight - 1, 29, LEG_W + 1, 2, rampIndex('wood', 1));

  for (const y of BOY_ARM_ROWS) {
    fillRect(grid, LEFT_ARM_X + o.armLeft, y, ARM_W, 1, SLEEVE);
    fillRect(grid, RIGHT_ARM_X + o.armRight, y, ARM_W, 1, SLEEVE);
  }
  outlineRect(grid, LEFT_ARM_X + o.armLeft, BOY_ARM_ROWS[0], ARM_W, BOY_ARM_ROWS.length, OUTLINE);
  outlineRect(grid, RIGHT_ARM_X + o.armRight, BOY_ARM_ROWS[0], ARM_W, BOY_ARM_ROWS.length, OUTLINE);
  const handY = BOY_ARM_ROWS[BOY_ARM_ROWS.length - 1] + 1;
  fillRect(grid, LEFT_ARM_X + o.armLeft, handY, ARM_W, 2, rampIndex('parchment', 3));
  fillRect(grid, RIGHT_ARM_X + o.armRight, handY, ARM_W, 2, rampIndex('parchment', 3));

  return grid;
}

export function boyFrame(pose: BoyPose | 'walk-left', step: number): Grid {
  if (pose === 'walk-left') return walkLeftFrame((step % 4) as 0 | 1 | 2 | 3);

  const g = createGrid(SHEET_W, SHEET_H, 0);
  // Idle keeps the breathing cycle. Walk uses walkOffsets: phase 1 lifts the body, feet stay put.
  const swing = pose === 'walk' ? walkOffsets((step % 4) as 0 | 1 | 2 | 3) : null;
  const bob = pose === 'idle' ? BREATH[step % BREATH.length] : swing ? swing.bob : 0;
  const legLeft = swing?.legLeft ?? 0;
  const legRight = swing?.legRight ?? 0;
  const armLeft = swing?.armLeft ?? 0;
  const armRight = swing?.armRight ?? 0;

  // Legs and shoes (moon jeans, wood shoes) on fixed ground rows 34-46.
  const leftLegX = LEFT_LEG_X + legLeft;
  const rightLegX = RIGHT_LEG_X + legRight;
  fillRect(g, leftLegX, 34, LEG_W, 10, TROUSER);
  fillRect(g, rightLegX, 34, LEG_W, 10, TROUSER);
  outlineRect(g, leftLegX, 34, LEG_W, 10, OUTLINE);
  outlineRect(g, rightLegX, 34, LEG_W, 10, OUTLINE);
  fillRect(g, leftLegX - 1, 44, LEG_W + 1, 3, rampIndex('wood', 1));
  fillRect(g, rightLegX - 1, 44, LEG_W + 1, 3, rampIndex('wood', 1));

  // Hoodie torso with a collar band.
  shadeRect(g, 8, 18 - bob, 16, 16, 'hoodie', 3, 1);
  fillRect(g, 11, 17 - bob, 10, 2, rampIndex('hoodie', 4));
  outlineRect(g, 8, 17 - bob, 16, 17, OUTLINE);

  // Arms swing opposite the legs on a walk. The right arm rises when interacting.
  const leftArmX = LEFT_ARM_X + armLeft;
  shadeRect(g, leftArmX, 19 - bob, ARM_W, 11, 'hoodie', 3, 2);
  outlineRect(g, leftArmX, 19 - bob, ARM_W, 11, OUTLINE);
  fillRect(g, leftArmX, 30 - bob, ARM_W, 2, rampIndex('parchment', 3));

  if (pose === 'interact') {
    const raiseTop = 8 + BREATH[step % BREATH.length];
    shadeRect(g, 24, raiseTop + 2, 4, 20 - raiseTop, 'hoodie', 3, 2);
    outlineRect(g, 24, raiseTop + 2, 4, 20 - raiseTop, OUTLINE);
    fillRect(g, 24, raiseTop, 4, 2, rampIndex('parchment', 4));
  } else {
    const rightArmX = RIGHT_ARM_X + armRight;
    shadeRect(g, rightArmX, 19 - bob, ARM_W, 11, 'hoodie', 3, 2);
    outlineRect(g, rightArmX, 19 - bob, ARM_W, 11, OUTLINE);
    fillRect(g, rightArmX, 30 - bob, ARM_W, 2, rampIndex('parchment', 3));
  }

  // Head with wood-brown hair across the top and two eyes.
  shadeRect(g, 10, 4 - bob, 12, 13, 'parchment', 5, 3);
  fillRect(g, 10, 4 - bob, 12, 4, rampIndex('wood', 1));
  fillRect(g, 13, 11 - bob, 2, 2, OUTLINE);
  fillRect(g, 18, 11 - bob, 2, 2, OUTLINE);
  outlineRect(g, 10, 4 - bob, 12, 13, OUTLINE);

  return g;
}

// Horizontal mirror. out[y][x] = grid[y][width - 1 - x]. The input grid is not mutated.
export function mirrorGrid(grid: Grid): Grid {
  const height = grid.length;
  if (height === 0) return [];
  const width = grid[0].length;
  const out: Grid = new Array(height);
  for (let y = 0; y < height; y++) {
    const row = grid[y];
    const mirrored: number[] = new Array(width);
    for (let x = 0; x < width; x++) mirrored[x] = row[width - 1 - x];
    out[y] = mirrored;
  }
  return out;
}

// Four left-facing walk poses, phases 0-3, and their horizontal mirrors as walk-right.
const walkLeftFrames = ([0, 1, 2, 3] as const).map((phase) => boyFrame('walk-left', phase));

export const BOY_WALK_FRAMES = {
  'walk-left': walkLeftFrames,
  'walk-right': walkLeftFrames.map(mirrorGrid),
};

export const BOY_SHEET_SOURCE: ArtSource = {
  id: 'character:boy-sheet',
  path: 'worlds/the-boys-room/characters/boy-sheet.png',
  frames: [
    ...[0, 1, 2, 3].map((step) => boyFrame('idle', step)),
    ...[0, 1, 2, 3, 4, 5].map((step) => boyFrame('walk', step)),
    ...[0, 1, 2, 3].map((step) => boyFrame('interact', step)),
  ],
  animations: {
    idle: { frames: [0, 1, 2, 3], frameRate: 4, repeat: -1 },
    walk: { frames: [4, 5, 6, 7, 8, 9], frameRate: 10, repeat: -1 },
    interact: { frames: [10, 11, 12, 13], frameRate: 8, repeat: 0 },
  },
  origin: { x: 0.5, y: 1 },
};

export const BOY_SOURCES: ArtSource[] = [BOY_SHEET_SOURCE, BOY_PORTRAIT_SOURCE];
