// Walk-cycle frames for the boy character. Moved out of ./boy so that file stays under the
// line limit; boy.ts re-exports these names. This module imports nothing from ./boy: boy.ts
// builds its sheet at load time, so an import back would be a cycle. The geometry constants
// below mirror the ones in boy.ts and must be kept in step with them.

import { createGrid, fillRect, outlineRect, rampIndex, shadeRect, type Grid } from './draw';
import { boyBodySide, BODY_OUTLINE } from './boyBody';
import { boyCapPixels } from './boyCap';
import { PALETTE } from '../lib/palette';
import { TRANSPARENT_INDEX } from '../lib/gridToRgba';

// Same cell as boy.ts SHEET_W × SHEET_H. This file cannot import boy.ts: boy.ts imports this module.
const SHEET_W = 32;
const SHEET_H = 48;

const OUTLINE = rampIndex('indigo', 0);

// Extreme leg swing in pixels. The four phases use four different offsets around this stride.
export const WALK_STRIDE = 2;

// Pixels the body rises on walk phase 1.
export const WALK_BOB = 1;

// Trouser rows on boyBodySide / boyBodyFront (shadeRect3 y=34, h=9). Walk shifts only these.
export const BOY_LEG_ROWS: number[] = [34, 35, 36, 37, 38, 39, 40, 41, 42];
// Legacy sleeve band for the placeholder paintWalk figure (walkLeftFrame until mirrored).
export const BOY_ARM_ROWS: number[] = [13, 14, 15, 16, 17, 18, 19];

// Placeholder paintWalk still draws in the old top-32 layout until walk-left is mirrored.
const PAINT_WALK_LEG_ROWS: number[] = [22, 23, 24, 25, 26, 27, 28];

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

// Split between boyBodySide's two trouser columns (left leg x<17, right leg x>=17).
const LEG_SPLIT_X = 17;

const OFFSETS_8: ReadonlyArray<readonly [number, number]> = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0],           [1, 0],
  [-1, 1],  [0, 1],  [1, 1],
];

// Contact, down, passing, up: [front, back] = [+S,-S], [+1,-1], [-S,+S], [-1,+1].
const LEG_CYCLE = [WALK_STRIDE, 1, -WALK_STRIDE, -1] as const;

export function walkOffsets(phase: 0 | 1 | 2 | 3): {
  legLeft: number;
  legRight: number;
  armLeft: number;
  armRight: number;
  bob: number;
} {
  // front leg (legLeft) / back leg (legRight) opposite signs; body bob on phase 1 only.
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

/** Palette index for a hex colour; grids store indices into PALETTE. Case-insensitive. */
function indexOfHex(hex: string): number {
  const want = hex.toLowerCase();
  const i = PALETTE.findIndex((h) => h.toLowerCase() === want);
  if (i < 0) throw new Error(`hex not in PALETTE: ${hex}`);
  return i;
}

/** Lift non-leg rows up by bob; BOY_LEG_ROWS stay put. */
function applyBob(grid: Grid, bob: number): void {
  if (bob === 0) return;
  const h = grid.length;
  const legSet = new Set(BOY_LEG_ROWS);
  const copy = grid.map((row) => row.slice());
  for (let y = 0; y < h; y++) {
    if (legSet.has(y)) continue;
    const srcY = y + bob;
    if (srcY < h && !legSet.has(srcY)) {
      grid[y] = copy[srcY].slice();
    } else {
      grid[y] = new Array(copy[y].length).fill(TRANSPARENT_INDEX);
    }
  }
}

/**
 * Shift opaque pixels in BOY_LEG_ROWS: left leg by legLeft, right leg by legRight.
 * Then refresh BODY_OUTLINE so the 1 px outline stays on the moved legs.
 */
function legsShifted(body: Grid, o: WalkOffsets): Grid {
  const grid = body.map((row) => row.slice());
  applyBob(grid, o.bob);

  const w = grid[0]?.length ?? 0;
  for (const y of BOY_LEG_ROWS) {
    const srcRow = body[y];
    const newRow = new Array(w).fill(TRANSPARENT_INDEX);
    for (let x = 0; x < w; x++) {
      const v = srcRow[x];
      if (v === TRANSPARENT_INDEX) continue;
      const dx = x < LEG_SPLIT_X ? o.legLeft : o.legRight;
      const nx = x + dx;
      if (nx >= 0 && nx < w) newRow[nx] = v;
    }
    grid[y] = newRow;
  }

  // Re-outline after the shift so moved legs keep a 1 px BODY_OUTLINE edge.
  const h = grid.length;
  const src = grid.map((row) => row.slice());
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (src[y][x] === TRANSPARENT_INDEX) continue;
      const touchesVoid = OFFSETS_8.some(([dx, dy]) => {
        const v = src[y + dy]?.[x + dx];
        return v === undefined || v === TRANSPARENT_INDEX;
      });
      if (touchesVoid) grid[y][x] = BODY_OUTLINE;
    }
  }
  return grid;
}

function paintCap(grid: Grid, view: 'front' | 'side'): void {
  for (const p of boyCapPixels(view)) {
    grid[p.y][p.x] = indexOfHex(p.color);
  }
}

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

  for (const y of PAINT_WALK_LEG_ROWS) {
    fillRect(grid, LEFT_LEG_X + o.legLeft, y, LEG_W, 1, TROUSER);
    fillRect(grid, RIGHT_LEG_X + o.legRight, y, LEG_W, 1, TROUSER);
  }
  outlineRect(grid, LEFT_LEG_X + o.legLeft, PAINT_WALK_LEG_ROWS[0], LEG_W, PAINT_WALK_LEG_ROWS.length, OUTLINE);
  outlineRect(grid, RIGHT_LEG_X + o.legRight, PAINT_WALK_LEG_ROWS[0], LEG_W, PAINT_WALK_LEG_ROWS.length, OUTLINE);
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

// walkRightFrame(i) = capOver(legsShifted(boyBodySide(), walkOffsets(i))).
// boyBodySide already faces right (nose on the right); no mirror.
export function walkRightFrame(phase: 0 | 1 | 2 | 3): Grid {
  const grid = legsShifted(boyBodySide(), walkOffsets(phase));
  paintCap(grid, 'side');
  return grid;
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

// Eight grids: walk-right 0-3 from walkRightFrame, then walk-left 0-3.
const walkRightFrames = ([0, 1, 2, 3] as const).map((phase) => walkRightFrame(phase));
const walkLeftFrames = ([0, 1, 2, 3] as const).map((phase) => walkLeftFrame(phase));

export const BOY_WALK_FRAMES = {
  'walk-right': walkRightFrames,
  'walk-left': walkLeftFrames,
};
