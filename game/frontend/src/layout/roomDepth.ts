import { baseY, type Box } from './roomLayout';

/** Room plate sits under the rug and every furniture sprite. */
export const BACKGROUND_DEPTH = -1;
export const RUG_DEPTH = 0;
export const OVERLAY_DEPTH_MIN = 300;

export const objectDepth = (b: Box) => baseY(b);
export const boyDepth = (feetY: number) => feetY;
