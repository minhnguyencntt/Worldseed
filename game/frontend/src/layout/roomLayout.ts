export const ROOM_FRAME_BORDER_PX = 4;

export const ROOM_W = 480;
export const ROOM_H = 270;
export const BOY_W = 32;
export const BOY_H = 48;
export const OBJECT_SCALE = 1;

export const ROOM_BACKGROUND_SIZE = { width: 480, height: 270 };

export const ROOM_OBJECT_SIZES: Record<string, { width: number; height: number }> = {
  'objects/bed': { width: 96, height: 52 },
  'objects/desk': { width: 80, height: 44 },
  'objects/computer': { width: 24, height: 22 },
  'objects/lamp': { width: 12, height: 24 },
  'objects/bookshelf': { width: 40, height: 72 },
  'objects/window': { width: 48, height: 40 },
  'objects/poster': { width: 32, height: 44 },
  'objects/plant': { width: 28, height: 44 },
  'objects/rug': { width: 120, height: 40 },
  'objects/door': { width: 36, height: 68 },
  'objects/secret-door': { width: 32, height: 64 },
  'objects/toy-chest': { width: 48, height: 32 },
  'objects/wardrobe': { width: 48, height: 80 },
  'objects/nightstand': { width: 32, height: 40 },
  'objects/backpack': { width: 24, height: 28 },
};

export const hasSpriteSize = (asset: string): boolean => Object.prototype.hasOwnProperty.call(ROOM_OBJECT_SIZES, asset);

/** Axis-aligned box in room space (sprite / interaction bounds). */
export type Box = { x: number; y: number; width: number; height: number };

/** Drawn sprite rect when origin point o sits at position p. */
export function spriteBounds(
  p: { x: number; y: number },
  o: { x: number; y: number },
  scale: number,
  s: { width: number; height: number },
): Box {
  const w = s.width * scale;
  const h = s.height * scale;
  return { x: p.x - o.x * w, y: p.y - o.y * h, width: w, height: h };
}

/** Bottom edge of a box — used as rendered depth for room objects. */
export const baseY = (b: Box): number => b.y + b.height;

/** Boy feet y in room space (origin at feet). Matches bedroom character position.y. */
export const BOY_FEET_Y = 240;

/** Top of the floor band (room y). Object base y values must stay within [FLOOR_TOP_Y, FLOOR_BOTTOM_Y]. */
export const FLOOR_TOP_Y = 140;

/** Bottom of the floor band (room y). Object base y values must stay within [FLOOR_TOP_Y, FLOOR_BOTTOM_Y]. */
export const FLOOR_BOTTOM_Y = 264;
