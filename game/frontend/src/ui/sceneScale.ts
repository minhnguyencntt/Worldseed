export const SCENE_W = 320;
export const SCENE_H = 180;

export interface SceneSize {
  width: number;
  height: number;
}

/**
 * Size of the hero scene inside a region: the largest whole multiple of 320x180
 * that fits both dimensions. If not even 1x fits, fit the region at 16:9 by the
 * limiting dimension, rounding down so nothing overflows.
 */
export function getSceneSize(regionWidth: number, regionHeight: number): SceneSize {
  if (!(regionWidth > 0) || !(regionHeight > 0)) return { width: 0, height: 0 };
  const n = Math.floor(Math.min(regionWidth / SCENE_W, regionHeight / SCENE_H));
  if (n >= 1) return { width: SCENE_W * n, height: SCENE_H * n };
  const width = Math.floor(Math.min(regionWidth, (regionHeight * 16) / 9));
  return { width, height: Math.floor((width * 9) / 16) };
}
