// Idle frame 1 is frame 0 with only IDLE_TORSO_HEAD_ROWS moved up by BREATH. Other rows stay.

import { BREATH, IDLE_TORSO_HEAD_ROWS, type BoyPose } from './boy';
import { boyBodyFront } from './boyBody';
import { boyCapPixels } from './boyCap';
import { PALETTE } from '../lib/palette';
import type { Grid } from './types';

// Keyed like BOY_WALK_FRAMES. idle holds sheet frame indices, not drawn grids.
export const BOY_IDLE_FRAMES = { idle: [0, 1] };

// Idle draws no leg or arm swing. boyFrame still takes a step; 0 is the unlifted stand.
export const IDLE_POSE: BoyPose = 'idle';

// boyFrame draws legs from row 34 (fillRect y = 34). The torso outline ends on the row above.
export const BODY_BOTTOM_ROW = 33;

/** Palette index for a hex colour; grids store indices into PALETTE. Case-insensitive. */
function indexOfHex(hex: string): number {
  const want = hex.toLowerCase();
  const i = PALETTE.findIndex((h) => h.toLowerCase() === want);
  if (i < 0) throw new Error(`hex not in PALETTE: ${hex}`);
  return i;
}

// Moves IDLE_TORSO_HEAD_ROWS up by BREATH: each listed row shows the frame 0 row BREATH rows
// below it. Rows outside the list, including arms and legs, are copied from frame 0 unchanged.
// Cap pixels painted into those rows move with the head.
export function shiftBreath(frame0: Grid): Grid {
  const frame1 = frame0.map((row) => row.slice());
  for (const row of IDLE_TORSO_HEAD_ROWS) {
    const source = row + BREATH;
    if (source < frame0.length) frame1[row] = frame0[source].slice();
  }
  return frame1;
}

export function boyIdleFrames(): Grid[] {
  const base = boyBodyFront();
  for (const p of boyCapPixels('front')) base[p.y][p.x] = indexOfHex(p.color);
  return [base, shiftBreath(base)];
}

// Grid is number[][] (row-major). Equal strings mean equal pixels.
export function serializeGrid(grid: Grid): string {
  return grid.map((row) => row.join(',')).join('\n');
}
