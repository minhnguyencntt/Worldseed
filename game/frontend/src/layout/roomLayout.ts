export const ROOM_FRAME_BORDER_PX = 4;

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
