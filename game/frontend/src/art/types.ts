// Shared art types: imported by the art modules so none of them needs to import sources.ts.

import type { AnimationDef, Origin } from '@game/assets/manifest';

export type Grid = number[][];

export type AlphaGrid = {
  width: number;
  height: number;
  alpha: number[][];
};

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

// Sources that carry palette-index frames. Alpha-texture sources (light effects) have no frames.
export type FrameArtSource = ArtSource & { frames: Grid[] };
