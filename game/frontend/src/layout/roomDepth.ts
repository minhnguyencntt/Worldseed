import { baseY, type Box } from './roomLayout';

export const RUG_DEPTH = 0;
export const OVERLAY_DEPTH_MIN = 300;

export const objectDepth = (b: Box) => baseY(b);
export const boyDepth = (feetY: number) => feetY;
