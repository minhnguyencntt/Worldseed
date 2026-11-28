// Boy character art for worlds/the-boys-room: portrait grid built with the helpers in ./draw.
// Each grid is row-major palette indices (see src/lib/palette.ts).

import type { FrameArtSource, Grid } from './types';
import { BOY_CLIPS } from '../../scripts/boyClips';
import { TRANSPARENT_INDEX } from '../lib/gridToRgba';
import { PALETTE } from '../lib/palette';
import { boyBodyFront } from './boyBody';
import { boyCapPixels } from './boyCap';
import {
  walkLeftFrame,
  walkRightFrame,
  BOY_WALK_FRAMES,
  walkOffsets,
  WALK_STRIDE,
  WALK_BOB,
  BOY_LEG_ROWS,
  BOY_ARM_ROWS,
} from './boyWalk';
import { boyIdleFrames } from './boyIdle';
import { boyInteractFrame, boyInteractFrames } from './boyInteract';

export {
  walkLeftFrame,
  walkRightFrame,
  walkOffsets,
  BOY_WALK_FRAMES,
  WALK_STRIDE,
  WALK_BOB,
  BOY_LEG_ROWS,
  BOY_ARM_ROWS,
};

/** Palette index for a hex colour; grids store indices into PALETTE. Case-insensitive. */
function indexOfHex(hex: string): number {
  const want = hex.toLowerCase();
  const i = PALETTE.findIndex((h) => h.toLowerCase() === want);
  if (i < 0) throw new Error(`hex not in PALETTE: ${hex}`);
  return i;
}

// 32x32 crop of boyBodyFront with the front cap overlaid (same boy and cap as the sheet).
export function boyPortraitGrid(): Grid {
  const grid = boyBodyFront().slice(0, 32).map((r) => [...r]);
  for (const { x, y, color } of boyCapPixels('front')) {
    if (x < 0 || x > 31 || y < 0 || y > 31) continue;
    grid[y][x] = indexOfHex(color);
  }
  for (const c of [
    [0, 0],
    [31, 0],
    [0, 31],
    [31, 31],
  ])
    grid[c[1]][c[0]] = TRANSPARENT_INDEX;
  return grid;
}

export const BOY_PORTRAIT_SOURCE: FrameArtSource = {
  id: 'character:boy-portrait',
  path: 'worlds/the-boys-room/characters/boy-portrait.png',
  frames: [boyPortraitGrid()],
};

// Every boy-sheet frame is this 32 by 48 cell. Idle and interact come from boyIdle/boyInteract; walk from boyFrame.
export type BoyPose = 'idle' | 'walk' | 'interact';

// Column reversal for a facing. Each row is copied and reversed; the input grid is not mutated.
export const mirrorGrid = (grid: Grid): Grid => grid.map((row) => [...row].reverse());

// Pixel rows the idle breath lifts. Frame 1 of boyIdleFrames moves IDLE_TORSO_HEAD_ROWS up by this many rows.
export const BREATH = 2;

// Cap (rows 2-8), head, and torso above the arms (through 18). Arm rows 19-31 and legs stay put.
// Idle frame 1 sets each of these rows to the frame 0 row BREATH rows below it, so the cap top
// at row 2 rises to row 0. Every row not in this list is copied from idle frame 0 unchanged.
export const IDLE_TORSO_HEAD_ROWS: readonly number[] = Array.from({ length: 19 }, (_, i) => i);

// Three interact frames. Each value is how many columns the arm rows move right of the standing rest pose.
export const BOY_INTERACT_FRAME_COUNT = 3;
export const BOY_INTERACT_ARM_REACH = [0, 1, 2] as const;

// Idle returns the two body+cap breath frames. Walk-right is from side body+cap; walk-left
// is mirrorGrid(walkRightFrame). Interact from boyInteractFrames.
export function boyFrame(pose: 'idle'): Grid[];
export function boyFrame(pose: 'walk-left' | 'walk-right' | 'interact', step: number): Grid;
export function boyFrame(
  pose: BoyPose | 'walk-left' | 'walk-right',
  step?: number,
): Grid | Grid[] {
  if (pose === 'idle') return boyIdleFrames();
  const phase = ((step ?? 0) % 4) as 0 | 1 | 2 | 3;
  if (pose === 'walk-left') return walkLeftFrame(phase);
  if (pose === 'walk-right') return walkRightFrame(phase);
  if (pose === 'interact') {
    const frames = boyInteractFrames();
    const index = step ?? 0;
    if (!Number.isInteger(index) || index < 0 || index >= frames.length) {
      throw new RangeError(`boy interact frame ${index}`);
    }
    return frames[index];
  }
  // pose === 'walk' is not used by the sheet; walk clips use walk-left / walk-right.
  return walkRightFrame(phase);
}

// Sheet index ranges: idle, walk-right, walk-left, then interact. The four ranges cover indices 0 through 12 once each.
export const BOY_SHEET_LAYOUT: Record<'walk-left' | 'walk-right' | 'idle' | 'interact', number[]> = {
  idle: [0, 1],
  'walk-right': [2, 3, 4, 5],
  'walk-left': [6, 7, 8, 9],
  interact: [10, 11, 12],
};

// Cells 0-12 in BOY_SHEET_LAYOUT order: idle, walk-right, walk-left, interact.
// No black base fill — frames already use TRANSPARENT_INDEX outside the boy.
// Lazy so importers of this module finish first.
let cachedSheetFrames: Grid[] | undefined;

function combinedBoySheetFrames(): Grid[] {
  if (cachedSheetFrames === undefined) {
    cachedSheetFrames = [
      ...boyIdleFrames(),
      ...BOY_WALK_FRAMES['walk-right'],
      ...BOY_WALK_FRAMES['walk-left'],
      ...boyInteractFrames(),
    ];
  }
  return cachedSheetFrames;
}

export const BOY_SHEET_SOURCE: FrameArtSource = {
  id: 'character:boy-sheet',
  path: 'worlds/the-boys-room/characters/boy-sheet.png',
  get frames() {
    return combinedBoySheetFrames();
  },
  // Frames-only clips. The manifest parser fills walk, idle and interact timing.
  animations: BOY_CLIPS,
  origin: { x: 0.5, y: 1 },
};

export const BOY_SOURCES: FrameArtSource[] = [BOY_SHEET_SOURCE, BOY_PORTRAIT_SOURCE];

export { boyIdleFrames, boyInteractFrame, boyInteractFrames };
