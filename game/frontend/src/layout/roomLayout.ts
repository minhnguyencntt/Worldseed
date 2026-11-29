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
};

/** Axis-aligned box in room space (sprite / interaction bounds). */
export type Box = { x: number; y: number; width: number; height: number };

/** Bottom edge of a box — used as rendered depth for room objects. */
export const baseY = (b: Box): number => b.y + b.height;

/** Boy feet y in room space (origin at feet). Matches bedroom character position.y. */
export const BOY_FEET_Y = 240;

/** Top of the floor band (room y); rug depth stays below boyDepth(FLOOR_TOP_Y). */
export const FLOOR_TOP_Y = 190;

/** Bottom of the floor / room (room y); overlays sit above this. */
export const FLOOR_BOTTOM_Y = 270;
