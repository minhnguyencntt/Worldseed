// Shared art types: imported by the art modules so none of them needs to import sources.ts.

import type { AnimationDef, Origin } from '@game/assets/manifest';
import type { AlphaGrid } from './lightShapes';

export type Grid = number[][];

// Frames-only object clip. The manifest parser fills frameRate and repeat.
export type FrameClip = { frames: number[] };

export interface ArtSource {
  id: string;
  path: string;
  frames?: Grid[];
  alphaTexture?: { alpha: AlphaGrid; color: string };
  animations?: Record<string, AnimationDef | number[] | FrameClip>;
  origin?: Origin;
}
