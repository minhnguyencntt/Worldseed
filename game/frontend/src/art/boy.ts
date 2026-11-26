// Boy character art for worlds/the-boys-room: portrait grid built with the helpers in ./draw.
// Each grid is row-major palette indices (see src/lib/palette.ts).

import type { ArtSource } from './types';
import { BOY_CLIPS } from '../../scripts/boyClips';
import { createGrid, fillRect, outlineRect, rampIndex, shadeRect, type Grid } from './draw';
import { walkLeftFrame, walkOffsets } from './boyWalk';
import { boyIdleFrames, shiftBreath } from './boyIdle';
import { boyInteractFrames } from './boyInteract';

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

// Every boy-sheet frame is this 32 by 48 cell. boyFrame draws idle and interact; the sheet lists 13 frames.
const SHEET_W = 32;
const SHEET_H = 48;
const OUTLINE = rampIndex('indigo', 0);

export type BoyPose = 'idle' | 'walk' | 'interact';

const LEFT_LEG_X = 10;
const RIGHT_LEG_X = 17;
const LEG_W = 5;
const LEFT_ARM_X = 4;
const RIGHT_ARM_X = 24;
const ARM_W = 4;
const TROUSER = rampIndex('moon', 1);

// Column reversal for a facing. Each row is copied and reversed; the input grid is not mutated.
export const mirrorGrid = (grid: Grid): Grid => grid.map((row) => [...row].reverse());

// Pixel rows the idle breath lifts. Frame 1 of boyFrame('idle') moves IDLE_TORSO_HEAD_ROWS up by this many rows.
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

// Upper-body offset over a 4-step idle breath. Steps two apart differ, so idle frames 0 and 2 are distinct.
const BREATH_CYCLE = [0, 1, BREATH, 1];

export function boyFrame(pose: 'idle'): Grid[];
export function boyFrame(pose: BoyPose | 'walk-left' | 'walk-right', step: number): Grid;
export function boyFrame(pose: BoyPose | 'walk-left' | 'walk-right', step?: number): Grid | Grid[] {
  // Idle with no step is the two-frame breath. Frame 0 is the unlifted stand. Frame 1 copies
  // frame 0, then moves only IDLE_TORSO_HEAD_ROWS up by BREATH (frame1[row] = frame0[row + BREATH]).
  // Arm, leg, and every other row stay as in frame 0.
  if (pose === 'idle' && step === undefined) {
    const frame0 = boyFrame('idle', 0);
    return [frame0, shiftBreath(frame0)];
  }
  const frameStep = step ?? 0;
  const phase = (frameStep % 4) as 0 | 1 | 2 | 3;
  // Walk-left is the authored pose (boyWalk walkLeftFrame, same as BOY_WALK_FRAMES['walk-left']);
  // walk-right is its horizontal mirror (same as BOY_WALK_FRAMES['walk-right']).
  if (pose === 'walk-left') return walkLeftFrame(phase);
  if (pose === 'walk-right') return mirrorGrid(walkLeftFrame(phase));

  const g = createGrid(SHEET_W, SHEET_H, 0);
  // Idle keeps the breathing cycle. Walk uses walkOffsets: phase 1 lifts the body, feet stay put.
  const swing = pose === 'walk' ? walkOffsets(phase) : null;
  const bob = pose === 'idle' ? BREATH_CYCLE[frameStep % BREATH_CYCLE.length] : swing ? swing.bob : 0;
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
    const raiseTop = 8 + BREATH_CYCLE[frameStep % BREATH_CYCLE.length];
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

export function boyInteractFrame(index: number): Grid {
  if (!Number.isInteger(index) || index < 0 || index >= BOY_INTERACT_FRAME_COUNT) throw new RangeError(`boy interact frame ${index}`);
  const base = boyFrame('idle', 0), shift = BOY_INTERACT_ARM_REACH[index], out = base.map((row) => row.slice());
  for (let y = 19; y <= 31; y++) for (let x = 0; x < base[y].length; x++) out[y][x] = x >= shift ? base[y][x - shift] : 0;
  return out;
}

// Sheet index ranges: idle, walk-right, walk-left, then interact. The four ranges cover indices 0 through 12 once each.
export const BOY_SHEET_LAYOUT: Record<'walk-left' | 'walk-right' | 'idle' | 'interact', number[]> = {
  idle: [0, 1],
  'walk-right': [2, 3, 4, 5],
  'walk-left': [6, 7, 8, 9],
  interact: [10, 11, 12],
};

// Cells 0-12 from boyFrame, in BOY_SHEET_LAYOUT order. Lazy so importers of this module finish first.
let cachedSheetFrames: Grid[] | undefined;

function combinedBoySheetFrames(): Grid[] {
  if (cachedSheetFrames === undefined) {
    cachedSheetFrames = [
      ...boyFrame('idle'),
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

export { boyIdleFrames, boyInteractFrames };
