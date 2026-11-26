// Walk-cycle frames for the boy character. Moved out of ./boy so that file stays under the
// line limit; boy.ts re-exports these names. This module imports nothing from ./boy: boy.ts
// builds its sheet at load time, so an import back would be a cycle. The geometry constants
// below mirror the ones in boy.ts and must be kept in step with them.

import { createGrid, fillRect, outlineRect, rampIndex, shadeRect, type Grid } from './draw';

// Same cell as boy.ts SHEET_W × SHEET_H. This file cannot import boy.ts: boy.ts imports this module.
const SHEET_W = 32;
const SHEET_H = 48;

const OUTLINE = rampIndex('indigo', 0);

// Extreme leg swing in pixels. The four phases use four different offsets around this stride.
export const WALK_STRIDE = 2;

// Pixels the body rises on walk phase 1.
export const WALK_BOB = 1;

// Leg and arm rows of the walk pose, inside the top 32 rows of the 32×48 sheet cell.
// Rows 32..47 stay empty so a walk frame is the same size as idle and interact.
// These bands are the leg and sleeve rows, painted with the sheet's moon trouser and hoodie sleeve.
export const BOY_LEG_ROWS: number[] = [22, 23, 24, 25, 26, 27, 28];
export const BOY_ARM_ROWS: number[] = [13, 14, 15, 16, 17, 18, 19];

// Shared with boy.ts (same values).
const LEFT_LEG_X = 10;
const RIGHT_LEG_X = 17;
const LEG_W = 5;
const LEFT_ARM_X = 4;
const RIGHT_ARM_X = 24;
const ARM_W = 4;
const TROUSER = rampIndex('moon', 1);

// Walk-only.
const SLEEVE = rampIndex('hoodie', 3);

// Contact, down, passing, up. Each phase has its own leg offset so the four frames cannot match.
const LEG_CYCLE = [WALK_STRIDE, 1, -WALK_STRIDE, -1] as const;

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

type WalkOffsets = {
  legLeft: number;
  legRight: number;
  armLeft: number;
  armRight: number;
  bob: number;
};

type FootLift = 'left' | 'right' | 'none';

// Shared walk body. Head and torso lift by bob; legs and arms stay on their rows and swing
// in opposite directions. A passing pose lifts one foot by a single row. Shoes, trousers
// and sleeves use the same ramp indices as the rest of the boy (wood, moon, hoodie, parchment).
function paintWalk(o: WalkOffsets, footLift: FootLift): Grid {
  const grid = createGrid(SHEET_W, SHEET_H, 0);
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
  const leftFootY = 29 - (footLift === 'left' ? 1 : 0);
  const rightFootY = 29 - (footLift === 'right' ? 1 : 0);
  fillRect(grid, LEFT_LEG_X + o.legLeft - 1, leftFootY, LEG_W + 1, 2, rampIndex('wood', 1));
  fillRect(grid, RIGHT_LEG_X + o.legRight - 1, rightFootY, LEG_W + 1, 2, rampIndex('wood', 1));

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

// Left-facing walk pose on the 32×48 sheet cell. The figure stays in the top 32 rows
// (the lower rows stay empty). No foot lift: both shoes stay on the ground row.
export function walkLeftFrame(phase: 0 | 1 | 2 | 3): Grid {
  return paintWalk(walkOffsets(phase), 'none');
}

// Walk-right stride. legOffset is WALK_STRIDE, 1, -WALK_STRIDE, -1 across the four frames.
// The left leg takes +legOffset and the right leg -legOffset. Each arm offset is the
// negation of that frame's leg offset, so the limbs swing in opposition. Frames 1 and 3
// lift one foot by a row.
export function walkRightFrame(phase: 0 | 1 | 2 | 3): Grid {
  const legOffset = LEG_CYCLE[phase];
  const armOffset = -legOffset;
  const footLift: FootLift = phase === 1 ? 'left' : phase === 3 ? 'right' : 'none';
  return paintWalk(
    {
      legLeft: legOffset,
      legRight: -legOffset,
      armLeft: armOffset,
      armRight: -armOffset,
      bob: phase === 1 ? WALK_BOB : 0,
    },
    footLift,
  );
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
const walkLeftFrames = ([0, 1, 2, 3] as const).map((phase) => walkLeftFrame(phase));

export const BOY_WALK_FRAMES = {
  'walk-left': walkLeftFrames,
  'walk-right': walkLeftFrames.map(mirrorGrid),
};
