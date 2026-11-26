import { describe, it, expect } from 'vitest';
// Committed app manifest (imported, not read with fs).
import manifest from '../../public/assets/worlds/the-boys-room/manifest.json';
import { BOY_SHEET_SOURCE } from '../src/art/boy';

// Boy sheet animation frames: every clip of character:boy-sheet must use distinct
// frame indices inside the sheet grid, and the grid cells behind those indices must differ.
describe('boyAnimationFrames', () => {
  const sheetEntry = manifest.assets.find((asset) => asset.id === 'character:boy-sheet');
  const animations = (sheetEntry?.animations ?? {}) as Record<string, number[]>;
  const frameCount = (sheetEntry?.frames as { frameCount: number } | undefined)?.frameCount ?? -1;

  it('every boy animation has pairwise distinct frames', () => {
    // Given the committed character:boy-sheet manifest entry
    expect(sheetEntry, 'character:boy-sheet entry').toBeDefined();
    expect(Object.keys(animations).length, 'character:boy-sheet animations').toBeGreaterThan(0);
    // Then each animation lists distinct frame indices inside 0..frameCount-1
    for (const [name, frames] of Object.entries(animations)) {
      expect(Array.isArray(frames), `${name} is a bare frame list`).toBe(true);
      expect(new Set(frames).size, `${name} has duplicate frame indices`).toBe(frames.length);
      for (const index of frames) {
        expect(index >= 0 && index < frameCount, `${name} index ${index} outside 0..${frameCount - 1}`).toBe(true);
      }
    }
  });

  it('boy sheet grid cells per animation are pairwise distinct', () => {
    // Given the boy sheet source and its grid cells
    const grid = BOY_SHEET_SOURCE.frames;
    expect(Object.keys(animations).length, 'character:boy-sheet animations').toBeGreaterThan(0);
    // Then for each animation the grid cells behind its frame indices are pairwise different
    for (const [name, frames] of Object.entries(animations)) {
      const cells = frames.map((index) => {
        expect(grid[index], `${name} index ${index} has a grid cell`).toBeDefined();
        return JSON.stringify(grid[index]);
      });
      expect(new Set(cells).size, `${name} has identical grid cells`).toBe(cells.length);
    }
  });
});
