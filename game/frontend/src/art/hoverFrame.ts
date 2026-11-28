// Hover frame: a 1 px lamp-coloured outline with a fully transparent centre.

import { TRANSPARENT_INDEX } from '../lib/gridToRgba';
import type { ArtSource } from './types';
import { createGrid, rampIndex, type Grid } from './draw';

export const HOVER_FRAME_SIZE = 16;

export function hoverFrameGrid(): Grid {
  const n = HOVER_FRAME_SIZE;
  const c = rampIndex('lamp', 4);
  const g = createGrid(n, n, TRANSPARENT_INDEX);
  for (let i = 0; i < n; i++) {
    g[0][i] = c;
    g[n - 1][i] = c;
    g[i][0] = c;
    g[i][n - 1] = c;
  }
  return g;
}

export const HOVER_FRAME_SOURCE: ArtSource = {
  id: 'ui/hover-frame',
  path: 'ui/frames/hover-frame.png',
  frames: [hoverFrameGrid()],
};
