// Front and side boy body grids: shaded materials plus a 1 px outline pass.
// Transparent background is palette index 0 (same empty cell createGrid uses elsewhere).

import { createGrid, fillRect, rampIndex, type Grid } from './draw';
import { TRANSPARENT_INDEX } from '../lib/gridToRgba';

const W = 32;
const H = 48;

/** Dark outline; distinct from transparent (0) and from every BODY_MATERIALS shade. */
export const BODY_OUTLINE = rampIndex('indigo', 1);

/** Highlight, base, shadow per material — all from PALETTE ramps via rampIndex. */
export const BODY_MATERIALS = {
  skin: [rampIndex('parchment', 5), rampIndex('parchment', 4), rampIndex('parchment', 2)],
  hair: [rampIndex('wood', 4), rampIndex('wood', 2), rampIndex('wood', 1)],
  shirt: [rampIndex('hoodie', 4), rampIndex('hoodie', 3), rampIndex('hoodie', 1)],
  trousers: [rampIndex('moon', 3), rampIndex('moon', 2), rampIndex('moon', 1)],
  shoes: [rampIndex('brass', 3), rampIndex('brass', 2), rampIndex('brass', 0)],
} as const;

const OFFSETS_8: ReadonlyArray<readonly [number, number]> = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0],           [1, 0],
  [-1, 1],  [0, 1],  [1, 1],
];

type Shades = readonly [number, number, number];

/** Fill a rect with base, then highlight on the top-left and shadow on the bottom-right. */
function shadeRect3(g: Grid, x: number, y: number, w: number, h: number, shades: Shades): void {
  const [hi, base, shadow] = shades;
  fillRect(g, x, y, w, h, base);
  if (h > 1) fillRect(g, x, y, Math.max(1, w - 1), 1, hi);
  if (w > 1) fillRect(g, x, y + 1, 1, Math.max(1, h - 2), hi);
  if (h > 1) fillRect(g, x, y + h - 1, w, 1, shadow);
  if (w > 1) fillRect(g, x + w - 1, y, 1, Math.max(1, h - 1), shadow);
}

/**
 * Last pass: every opaque pixel with a transparent 8-neighbour (or off-frame)
 * becomes BODY_OUTLINE. Transparent pixels are left unchanged.
 */
function outlineBody(grid: Grid): void {
  const h = grid.length;
  const w = grid[0]?.length ?? 0;
  const src = grid.map((row) => row.slice());
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (src[y][x] === TRANSPARENT_INDEX) continue;
      const touchesVoid = OFFSETS_8.some(([dx, dy]) => {
        const v = src[y + dy]?.[x + dx];
        return v === undefined || v === TRANSPARENT_INDEX;
      });
      if (touchesVoid) grid[y][x] = BODY_OUTLINE;
    }
  }
}

/** Front-facing 32×48 body: shoes → trousers → shirt/arms → neck → head/hair/face. */
export function boyBodyFront(): Grid {
  const g = createGrid(W, H, TRANSPARENT_INDEX);
  const { skin, hair, shirt, trousers, shoes } = BODY_MATERIALS;

  // Shoes (bottom rows). Tall enough that interior pixels keep all 3 shades.
  shadeRect3(g, 9, 43, 6, 4, shoes);
  shadeRect3(g, 17, 43, 6, 4, shoes);
  fillRect(g, 11, 45, 1, 1, shoes[0]);
  fillRect(g, 12, 45, 1, 1, shoes[1]);
  fillRect(g, 13, 45, 1, 1, shoes[2]);

  // Trousers with a gap between the legs.
  shadeRect3(g, 10, 34, 5, 9, trousers);
  shadeRect3(g, 17, 34, 5, 9, trousers);
  fillRect(g, 11, 38, 1, 1, trousers[0]);
  fillRect(g, 12, 38, 1, 1, trousers[1]);
  fillRect(g, 13, 38, 1, 1, trousers[2]);

  // Shirt torso, sleeves and arms (hands in skin).
  shadeRect3(g, 8, 18, 16, 16, shirt);
  shadeRect3(g, 4, 19, 4, 11, shirt);
  shadeRect3(g, 24, 19, 4, 11, shirt);
  fillRect(g, 12, 24, 1, 1, shirt[0]);
  fillRect(g, 15, 24, 1, 1, shirt[1]);
  fillRect(g, 18, 24, 1, 1, shirt[2]);
  shadeRect3(g, 4, 30, 4, 2, skin);
  shadeRect3(g, 24, 30, 4, 2, skin);

  // Neck.
  shadeRect3(g, 13, 16, 6, 2, skin);

  // Head in skin.
  shadeRect3(g, 10, 5, 12, 11, skin);
  fillRect(g, 14, 12, 1, 1, skin[0]);
  fillRect(g, 15, 12, 1, 1, skin[1]);
  fillRect(g, 16, 12, 1, 1, skin[2]);

  // Hair across the top and sides; cap area left as hair.
  shadeRect3(g, 10, 4, 12, 5, hair);
  fillRect(g, 12, 6, 2, 2, hair[0]);
  fillRect(g, 15, 6, 2, 2, hair[1]);
  fillRect(g, 17, 6, 2, 2, hair[2]);
  fillRect(g, 11, 9, 2, 2, hair[1]);
  fillRect(g, 19, 9, 2, 2, hair[1]);

  // Eyes and mouth in the darkest skin / hair shade.
  fillRect(g, 13, 11, 2, 2, skin[2]);
  fillRect(g, 18, 11, 2, 2, hair[2]);
  fillRect(g, 14, 14, 4, 1, skin[2]);

  outlineBody(g);
  return g;
}

/** Side-facing (right) 32×48 body: narrower profile, hair at the back, shoes pointing right. */
export function boyBodySide(): Grid {
  const g = createGrid(W, H, TRANSPARENT_INDEX);
  const { skin, hair, shirt, trousers, shoes } = BODY_MATERIALS;

  // Shoes pointing right (toe extends past the heel).
  shadeRect3(g, 14, 43, 8, 4, shoes);
  fillRect(g, 21, 44, 1, 1, shoes[0]);
  fillRect(g, 16, 45, 1, 1, shoes[0]);
  fillRect(g, 17, 45, 1, 1, shoes[1]);
  fillRect(g, 18, 45, 1, 1, shoes[2]);

  // Trousers: two legs side by side.
  shadeRect3(g, 13, 34, 4, 9, trousers);
  shadeRect3(g, 17, 34, 4, 9, trousers);
  fillRect(g, 14, 38, 1, 1, trousers[0]);
  fillRect(g, 15, 38, 1, 1, trousers[1]);
  fillRect(g, 18, 38, 1, 1, trousers[2]);

  // Shirt with one visible arm (far arm hidden).
  shadeRect3(g, 12, 18, 10, 16, shirt);
  shadeRect3(g, 20, 19, 4, 11, shirt);
  fillRect(g, 14, 24, 1, 1, shirt[0]);
  fillRect(g, 16, 24, 1, 1, shirt[1]);
  fillRect(g, 18, 24, 1, 1, shirt[2]);
  shadeRect3(g, 20, 30, 4, 2, skin);

  // Neck.
  shadeRect3(g, 15, 16, 4, 2, skin);

  // Head; hair at the back (left); eye and nose on the right edge.
  shadeRect3(g, 13, 5, 9, 11, skin);
  fillRect(g, 16, 12, 1, 1, skin[0]);
  fillRect(g, 17, 12, 1, 1, skin[1]);
  fillRect(g, 18, 12, 1, 1, skin[2]);
  shadeRect3(g, 12, 4, 6, 9, hair);
  fillRect(g, 13, 6, 2, 2, hair[0]);
  fillRect(g, 15, 6, 1, 2, hair[1]);
  fillRect(g, 14, 8, 2, 2, hair[2]);
  // One eye and a nose on the right edge of the face.
  fillRect(g, 19, 11, 2, 2, skin[2]);
  fillRect(g, 21, 12, 1, 2, hair[2]);
  fillRect(g, 16, 14, 3, 1, skin[2]);

  outlineBody(g);
  return g;
}
