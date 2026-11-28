// Hover frame: a 1 px lamp-coloured outline with a fully transparent centre.

import { TRANSPARENT_INDEX } from '../lib/gridToRgba';
import { PALETTE_RAMPS } from '../lib/palette';
import type { ArtSource } from './types';
import type { AlphaGrid } from './lightShapes';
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

/** Palette-index outline → binary alpha grid for the alpha-texture art path. */
function hoverFrameAlpha(grid: Grid): AlphaGrid {
  const height = grid.length;
  const width = grid[0]?.length ?? 0;
  return {
    width,
    height,
    alpha: grid.map((row) => row.map((idx) => (idx === TRANSPARENT_INDEX ? 0 : 255))),
  };
}

// Alpha-texture (no frames at runtime): generateAssets renders the outline PNG, and
// frame-based scene checks (e.g. transparent corners) skip sources without frames —
// required because a 1 px edge outline has opaque corners by design.
export const HOVER_FRAME_SOURCE: ArtSource = {
  id: 'ui/hover-frame',
  path: 'ui/frames/hover-frame.png',
  alphaTexture: {
    alpha: hoverFrameAlpha(hoverFrameGrid()),
    color: PALETTE_RAMPS.lamp[4],
  },
};
