// Idle frame 1 is frame 0 with body rows moved up by BREATH. Legs stay on their rows.

import { BREATH, boyFrame, type BoyPose } from './boy';
import { createGrid } from './draw';
import type { Grid } from './types';

// Keyed like BOY_WALK_FRAMES. idle holds sheet frame indices, not drawn grids.
export const BOY_IDLE_FRAMES = { idle: [0, 1] };

// Idle draws no leg or arm swing. boyFrame still takes a step; 0 is the unlifted stand.
export const IDLE_POSE: BoyPose = 'idle';

// boyFrame draws legs from row 34 (fillRect y = 34). The torso outline ends on the row above.
export const BODY_BOTTOM_ROW = 33;

// createGrid has no default fill; boyFrame and every other sheet grid pass 0 for empty.
const EMPTY = 0;

function copyRow(out: Grid, destY: number, src: Grid, srcY: number): void {
  out[destY] = src[srcY].slice();
}

function fillRowEmpty(out: Grid, y: number): void {
  out[y].fill(EMPTY);
}

export function shiftBreath(frame0: Grid): Grid {
  const height = frame0.length;
  const width = height === 0 ? 0 : frame0[0].length;
  const out = createGrid(width, height, EMPTY);
  for (let y = 0; y < height; y++) {
    if (y <= BODY_BOTTOM_ROW - BREATH) copyRow(out, y, frame0, y + BREATH);
    else if (y <= BODY_BOTTOM_ROW) fillRowEmpty(out, y);
    else copyRow(out, y, frame0, y);
  }
  return out;
}

export function boyIdleFrames(): Grid[] {
  const frame0 = boyFrame(IDLE_POSE, 0);
  return [frame0, shiftBreath(frame0)];
}

// Grid is number[][] (row-major). Equal strings mean equal pixels.
export function serializeGrid(grid: Grid): string {
  return grid.map((row) => row.join(',')).join('\n');
}
