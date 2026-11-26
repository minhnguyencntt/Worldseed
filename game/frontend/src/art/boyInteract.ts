// Interact frames for the boy sheet. Rest is the unlifted idle pose from boyFrame
// (the same helper boyIdle.ts uses). Only the right arm — the arm boy.ts raises
// when interacting — moves. Colours stay the palette indices already in that pose.

import { boyFrame } from './boy';
import { IDLE_POSE } from './boyIdle';
import type { Grid } from './types';

export const BOY_INTERACT_FRAMES = [0, 1, 2] as const;

// boy.ts idle step 0, bob 0: right arm at x 24, width 4, sleeve rows 19-29, hand rows 30-31.
const ARM_X = 24;
const ARM_W = 4;
const ARM_Y = 19;
const ARM_H = 13;

// Frame 0 lifts that arm. Frame 1 reaches it outward, away from the torso.
const RAISE_ROWS = 2;
const REACH_COLUMNS = 2;

// Same empty cell boyFrame passes to createGrid. It is also rampIndex('indigo', 0).
const EMPTY = 0;

function restPose(): Grid {
  return boyFrame(IDLE_POSE, 0);
}

function moveArm(grid: Grid, dCol: number, dRow: number): Grid {
  const out = grid.map((row) => row.slice());
  const stamp: number[][] = [];
  for (let dy = 0; dy < ARM_H; dy++) {
    stamp.push(out[ARM_Y + dy].slice(ARM_X, ARM_X + ARM_W));
    for (let dx = 0; dx < ARM_W; dx++) out[ARM_Y + dy][ARM_X + dx] = EMPTY;
  }
  for (let dy = 0; dy < ARM_H; dy++) {
    const y = ARM_Y + dy + dRow;
    if (y < 0 || y >= out.length) continue;
    for (let dx = 0; dx < ARM_W; dx++) {
      const x = ARM_X + dx + dCol;
      if (x < 0 || x >= out[y].length) continue;
      out[y][x] = stamp[dy][dx];
    }
  }
  return out;
}

export function boyInteractFrame(index: 0 | 1 | 2): Grid {
  const rest = restPose();
  if (index === 0) return moveArm(rest, 0, -RAISE_ROWS);
  if (index === 1) return moveArm(rest, REACH_COLUMNS, 0);
  return rest;
}

// Three interact grids, indices 0-2, in sheet order.
export function boyInteractFrames(): Grid[] {
  return BOY_INTERACT_FRAMES.map((index) => boyInteractFrame(index));
}
