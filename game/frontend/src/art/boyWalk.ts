// Walk-cycle frames for the boy character. Moved out of ./boy so that file stays under the
// line limit; boy.ts re-exports these names. This module imports nothing from ./boy: boy.ts
// builds its sheet at load time, so an import back would be a cycle. The geometry constants
// below mirror the ones in boy.ts and must be kept in step with them.

import { type Grid } from './draw';
import { boyBodySide, BODY_OUTLINE } from './boyBody';
import { boyCapPixels } from './boyCap';
import { PALETTE } from '../lib/palette';
import { TRANSPARENT_INDEX } from '../lib/gridToRgba';

// Extreme leg swing in pixels. The four phases use four different offsets around this stride.
export const WALK_STRIDE = 2;

// Pixels the body rises on walk phase 1.
export const WALK_BOB = 1;

// Trouser rows on boyBodySide / boyBodyFront (shadeRect3 y=34, h=9). Walk shifts only these.
export const BOY_LEG_ROWS: number[] = [34, 35, 36, 37, 38, 39, 40, 41, 42];
// Side-view sleeve band on boyBodySide (shadeRect3 x=20 y=19 h=11). Walk swings these.
export const BOY_ARM_ROWS: number[] = [19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29];

// Split between boyBodySide's two trouser columns (left leg x<17, right leg x>=17).
const LEG_SPLIT_X = 17;
// Left edge of the visible side-view sleeve (boyBodySide shadeRect3 x=20).
const ARM_X_MIN = 20;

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
 * Shift opaque pixels in BOY_LEG_ROWS (left/right leg) and BOY_ARM_ROWS (visible sleeve).
 * Then refresh BODY_OUTLINE so the 1 px outline stays on the moved limbs.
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

  // Swing the visible side-view sleeve by armRight (opposite the front leg). Torso columns stay.
  for (const y of BOY_ARM_ROWS) {
    const srcRow = grid[y].slice();
    const newRow = srcRow.slice();
    for (let x = ARM_X_MIN; x < w; x++) newRow[x] = TRANSPARENT_INDEX;
    for (let x = ARM_X_MIN; x < w; x++) {
      const v = srcRow[x];
      if (v === TRANSPARENT_INDEX) continue;
      const nx = x + o.armRight;
      if (nx >= 0 && nx < w) newRow[nx] = v;
    }
    grid[y] = newRow;
  }

  // Re-outline after the shift so moved limbs keep a 1 px BODY_OUTLINE edge.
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

// walkRightFrame(i) = capOver(legsShifted(boyBodySide(), walkOffsets(i))).
// boyBodySide already faces right (nose on the right); no mirror.
export function walkRightFrame(phase: 0 | 1 | 2 | 3): Grid {
  const grid = legsShifted(boyBodySide(), walkOffsets(phase));
  paintCap(grid, 'side');
  return grid;
}

// Left-facing walk: horizontal mirror of walk-right so the logo and nose stay on the left.
export const walkLeftFrame = (i: number): Grid =>
  mirrorGrid(walkRightFrame(i as 0 | 1 | 2 | 3));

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
