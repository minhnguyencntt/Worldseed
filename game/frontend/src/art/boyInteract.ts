// Interact frames: boyBodyFront plus a reaching right arm and the front cap overlay.

import { BOY_INTERACT_ARM_REACH } from './boy';
import { boyBodyFront, BODY_MATERIALS } from './boyBody';
import { boyCapPixels } from './boyCap';
import { PALETTE } from '../lib/palette';
import type { Grid } from './types';

export const BOY_INTERACT_FRAMES = [0, 1, 2] as const;

// Right arm on boyBodyFront: sleeve at x 24 w 4 rows 19-29, hand rows 30-31.
const ARM_X = 24;
const ARM_W = 4;
const SLEEVE_Y = 19;
const SLEEVE_H = 11;
const HAND_Y = 30;
const HAND_H = 2;

/** Palette index for a hex colour; grids store indices into PALETTE. Case-insensitive. */
function indexOfHex(hex: string): number {
  const want = hex.toLowerCase();
  const i = PALETTE.findIndex((h) => h.toLowerCase() === want);
  if (i < 0) throw new Error(`hex not in PALETTE: ${hex}`);
  return i;
}

/** Draw `reach` extra columns of sleeve/skin to the right of the standing right arm. */
function drawReachingArm(grid: Grid, reach: number): void {
  if (reach <= 0) return;
  const sleeve = BODY_MATERIALS.shirt[1];
  const skin = BODY_MATERIALS.skin[1];
  const startX = ARM_X + ARM_W;
  for (let dx = 0; dx < reach; dx++) {
    const x = startX + dx;
    if (x >= grid[0].length) break;
    for (let dy = 0; dy < SLEEVE_H; dy++) grid[SLEEVE_Y + dy][x] = sleeve;
    for (let dy = 0; dy < HAND_H; dy++) grid[HAND_Y + dy][x] = skin;
  }
}

export function boyInteractFrame(index: number): Grid {
  if (!Number.isInteger(index) || index < 0 || index >= BOY_INTERACT_ARM_REACH.length) {
    throw new RangeError(`boy interact frame ${index}`);
  }
  const reach = BOY_INTERACT_ARM_REACH[index as 0 | 1 | 2];
  const grid = boyBodyFront();
  drawReachingArm(grid, reach);
  for (const p of boyCapPixels('front')) grid[p.y][p.x] = indexOfHex(p.color);
  return grid;
}

// Three interact grids, indices 0-2, in sheet order (reach grows each frame).
export function boyInteractFrames(): Grid[] {
  return [boyInteractFrame(0), boyInteractFrame(1), boyInteractFrame(2)];
}
