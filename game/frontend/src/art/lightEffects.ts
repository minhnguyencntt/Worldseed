// Light-effect alpha textures for worlds/the-boys-room.
// Sizes copied from bedroom.yaml effects; colours from PALETTE_RAMPS matching those specs.

import type { ArtSource } from './types';
import { lightShapeGrid, type LightKind } from './lightShapes';
import { PALETTE_RAMPS } from '../lib/palette';

/** Width/height per LightKind from the bedroom scene effect spec. */
export const EFFECT_SIZES: Record<LightKind, { width: number; height: number }> = {
  // lampGlow radius 48 → diameter texture
  glow: { width: 96, height: 96 },
  // moonlightShaft area
  shaft: { width: 90, height: 200 },
  // doorLight area
  doorLight: { width: 32, height: 2 },
  // ambientLight / vignette cover the full 480×270 room (same as dust area)
  ambientTint: { width: 480, height: 270 },
  vignette: { width: 480, height: 270 },
};

const EFFECT_META: {
  kind: LightKind;
  file: string;
  color: string;
}[] = [
  { kind: 'glow', file: 'glow', color: PALETTE_RAMPS.lamp[4] }, // lampGlow #f9a84a
  { kind: 'shaft', file: 'shaft', color: PALETTE_RAMPS.moon[5] }, // moonlightShaft #cfe0f5
  { kind: 'doorLight', file: 'door-light', color: PALETTE_RAMPS.lamp[5] }, // doorLight #fdd58a
  { kind: 'ambientTint', file: 'ambient-tint', color: PALETTE_RAMPS.lamp[5] }, // ambientLight #fdd58a
  { kind: 'vignette', file: 'vignette', color: PALETTE_RAMPS.indigo[0] }, // vignette #0b0a1e
];

export const LIGHT_EFFECT_SOURCES: ArtSource[] = EFFECT_META.map(({ kind, file, color }) => {
  const { width, height } = EFFECT_SIZES[kind];
  return {
    id: `scene:effect-${file}`,
    path: `worlds/the-boys-room/effects/${file}.png`,
    alphaTexture: {
      alpha: lightShapeGrid(kind, width, height),
      color,
    },
  };
});
