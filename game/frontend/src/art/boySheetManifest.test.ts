// UNIT-341 (REQ-168): every animation's frames in the committed manifest are pairwise distinct as rendered grids.
// Frames are rendered with the real boyIdle/boyInteract/boy helpers and gridToRgba; nothing is mocked.

import { describe, it, expect } from 'vitest';
import manifest from '../../../public/assets/worlds/the-boys-room/manifest.json';
import { boyFrame } from './boy';
import { boyIdleFrames } from './boyIdle';
import { boyInteractFrames } from './boyInteract';
import { gridToRgba } from '../lib/gridToRgba';
import type { Grid } from './types';

type ManifestAsset = { id: string; animations?: Record<string, { frames: number[] }> };

const entry = (manifest.assets as ManifestAsset[]).find((asset) => asset.id === 'character:boy-sheet');

// Sheet index -> grid, using the same layout as BOY_SHEET_LAYOUT:
// 0-1 idle breath, 2-5 walk-right, 6-9 walk-left, 10-12 interact.
const sheetGrids = (): Grid[] => [
  ...boyIdleFrames(),
  ...[0, 1, 2, 3].map((step) => boyFrame('walk-right', step)),
  ...[0, 1, 2, 3].map((step) => boyFrame('walk-left', step)),
  ...boyInteractFrames(),
];

// Renders a grid to its RGBA bytes, so two frames compare by the pixels they draw.
const rgba = (grid: Grid): string => {
  const img = gridToRgba(grid);
  return `${img.width}x${img.height}:${Array.from(img.data).join(',')}`;
};

describe('boy sheet manifest frames are pairwise distinct (REQ-168)', () => {
  const grids = sheetGrids();

  it('every animation in the manifest has pairwise distinct rendered frames', () => {
    // Given each animation of character:boy-sheet in manifest.json and the rendered sheet grids,
    // When the frames of one animation are rendered to RGBA,
    // Then every pair of frames in that animation has different RGBA content.
    expect(entry, 'character:boy-sheet entry in manifest.json').toBeDefined();
    const animations = entry!.animations ?? {};
    expect(Object.keys(animations).length).toBeGreaterThan(0);

    for (const [name, clip] of Object.entries(animations)) {
      const rendered = clip.frames.map((index) => {
        const grid = grids[index];
        expect(grid, `${name}: sheet frame ${index} exists`).toBeDefined();
        return rgba(grid);
      });
      for (let i = 0; i < rendered.length; i++) {
        for (let j = i + 1; j < rendered.length; j++) {
          expect(
            rendered[i],
            `${name}: frame ${clip.frames[i]} must differ from frame ${clip.frames[j]}`,
          ).not.toEqual(rendered[j]);
        }
      }
    }
  });
});
