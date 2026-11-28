// Boy character art for worlds/the-boys-room: portrait grid built with the helpers in ./draw.
// Each grid is row-major palette indices (see src/lib/palette.ts).

import type { ArtSource } from './types';
import { BOY_CLIPS } from '../../scripts/boyClips';
import { createGrid, fillRect, outlineRect, rampIndex, shadeRect, type Grid } from './draw';
import { walkLeftFrame } from './boyWalk';
import { boyIdleFrames } from './boyIdle';
import { boyInteractFrame, boyInteractFrames } from './boyInteract';

export {
  walkLeftFrame,
  walkOffsets,
  BOY_WALK_FRAMES,
  WALK_STRIDE,
  WALK_BOB,
  BOY_LEG_ROWS,
  BOY_ARM_ROWS,
} from './boyWalk';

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

// Every boy-sheet frame is this 32 by 48 cell. Idle and interact come from boyIdle/boyInteract; walk from boyFrame.
export type BoyPose = 'idle' | 'walk' | 'interact';

// Column reversal for a facing. Each row is copied and reversed; the input grid is not mutated.
export const mirrorGrid = (grid: Grid): Grid => grid.map((row) => [...row].reverse());

// Pixel rows the idle breath lifts. Frame 1 of boyIdleFrames moves IDLE_TORSO_HEAD_ROWS up by this many rows.
export const BREATH = 2;

// One row above the drawn crown (3), head rows 4-16, and the torso rows above the arms (17-18).
// The crown's outline is palette index 0, so the first opaque head row is 5. Lifting from row 3
// lets that opaque row land on row 3, two rows above frame 0. Arm rows 19-31 and leg rows stay put.
// Idle frame 1 sets each of these rows to the frame 0 row BREATH rows below it.
// Every row not in this list is copied from idle frame 0 unchanged.
export const IDLE_TORSO_HEAD_ROWS: readonly number[] = Array.from({ length: 16 }, (_, i) => i + 3);

// Three interact frames. Each value is how many columns the arm rows move right of the standing rest pose.
export const BOY_INTERACT_FRAME_COUNT = 3;
export const BOY_INTERACT_ARM_REACH = [0, 1, 2] as const;

// Idle returns the two body+cap breath frames. Walk-left is authored; walk-right is its mirror.
// Interact indexes boyInteractFrames (body, cap, growing reach). No old figure is drawn here.
export function boyFrame(pose: 'idle'): Grid[];
export function boyFrame(pose: 'walk-left' | 'walk-right' | 'interact', step: number): Grid;
export function boyFrame(
  pose: BoyPose | 'walk-left' | 'walk-right',
  step?: number,
): Grid | Grid[] {
  if (pose === 'idle') return boyIdleFrames();
  const phase = ((step ?? 0) % 4) as 0 | 1 | 2 | 3;
  if (pose === 'walk-left') return walkLeftFrame(phase);
  if (pose === 'walk-right') return mirrorGrid(walkLeftFrame(phase));
  if (pose === 'interact') {
    const frames = boyInteractFrames();
    const index = step ?? 0;
    if (!Number.isInteger(index) || index < 0 || index >= frames.length) {
      throw new RangeError(`boy interact frame ${index}`);
    }
    return frames[index];
  }
  // pose === 'walk' is not used by the sheet; walk clips use walk-left / walk-right.
  return mirrorGrid(walkLeftFrame(phase));
}

// Sheet index ranges: idle, walk-right, walk-left, then interact. The four ranges cover indices 0 through 12 once each.
export const BOY_SHEET_LAYOUT: Record<'walk-left' | 'walk-right' | 'idle' | 'interact', number[]> = {
  idle: [0, 1],
  'walk-right': [2, 3, 4, 5],
  'walk-left': [6, 7, 8, 9],
  interact: [10, 11, 12],
};

// Cells 0-12 in BOY_SHEET_LAYOUT order: idle and interact from boyIdle/boyInteract, walk unchanged.
// Lazy so importers of this module finish first.
let cachedSheetFrames: Grid[] | undefined;

function combinedBoySheetFrames(): Grid[] {
  if (cachedSheetFrames === undefined) {
    cachedSheetFrames = [
      ...boyIdleFrames(),
      ...([0, 1, 2, 3] as const).map((step) => boyFrame('walk-right', step)),
      ...([0, 1, 2, 3] as const).map((step) => boyFrame('walk-left', step)),
      ...boyInteractFrames(),
    ];
  }
  return cachedSheetFrames;
}

export const BOY_SHEET_SOURCE: ArtSource = {
  id: 'character:boy-sheet',
  path: 'worlds/the-boys-room/characters/boy-sheet.png',
  get frames() {
    return combinedBoySheetFrames();
  },
  // Frames-only clips. The manifest parser fills walk, idle and interact timing.
  animations: BOY_CLIPS,
  origin: { x: 0.5, y: 1 },
};

export const BOY_SOURCES: ArtSource[] = [BOY_SHEET_SOURCE, BOY_PORTRAIT_SOURCE];

export { boyIdleFrames, boyInteractFrame, boyInteractFrames };
