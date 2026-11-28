// Scene extras for worlds/the-boys-room: the open secret door and the dust mote effect.
// Each grid is a palette-index grid (see src/lib/palette.ts) built from draw.ts helpers.

import type { FrameArtSource } from './types';
import { createGrid, fillRect, outlineRect, rampIndex, shadeLit, type Grid } from './draw';
import { TRANSPARENT_INDEX } from '../lib/gridToRgba';

const SECRET_DOOR_WIDTH = 32;
const SECRET_DOOR_HEIGHT = 64;
const FURNITURE_OUTLINE = rampIndex('hoodie', 0);

/** Keep the 4 sprite corners transparent so the opaque outline ring does not fill them. */
function clearCorners(g: Grid): void {
  const h = g.length;
  const w = g[0].length;
  g[0][0] = TRANSPARENT_INDEX;
  g[0][w - 1] = TRANSPARENT_INDEX;
  g[h - 1][0] = TRANSPARENT_INDEX;
  g[h - 1][w - 1] = TRANSPARENT_INDEX;
}

// Open secret door: stone/brick body with horizontal seams, FURNITURE_OUTLINE, shadeLit, clearCorners (REQ-287).
function secretDoorGrid(): Grid {
  const w = SECRET_DOOR_WIDTH;
  const h = SECRET_DOOR_HEIGHT;
  const g = createGrid(w, h, 0);
  fillRect(g, 0, 0, w, h, rampIndex('parchment', 3));
  const seamH = 1;
  const seams = [16, 32, 48];
  for (const seamY of seams) {
    fillRect(g, 1, seamY, w - 2, seamH, rampIndex('parchment', 1));
  }
  outlineRect(g, 0, 0, w, h, FURNITURE_OUTLINE);
  // 1 px inset body, then each seam so left/top stay lighter.
  shadeLit(g, 1, 1, w - 2, h - 2);
  for (const seamY of seams) {
    shadeLit(g, 1, seamY, w - 2, seamH);
  }
  clearCorners(g);
  return g;
}

// Dust mote: a 4x4 moon-ramp dot with transparent corners.
function dustGrid(): Grid {
  const g = createGrid(4, 4, rampIndex('moon', 4));
  fillRect(g, 0, 0, 1, 1, 0);
  fillRect(g, 3, 0, 1, 1, 0);
  fillRect(g, 0, 3, 1, 1, 0);
  fillRect(g, 3, 3, 1, 1, 0);
  return g;
}

export const SCENE_EXTRA_SOURCES: FrameArtSource[] = [
  { id: 'objects/secret-door-open', path: 'worlds/the-boys-room/objects/secret-door-open.png', frames: [secretDoorGrid()] },
  { id: 'effect:dust', path: 'worlds/the-boys-room/effects/dust.png', frames: [dustGrid()] },
];
