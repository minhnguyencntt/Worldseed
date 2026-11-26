import { describe, it, expect } from 'vitest';
// Committed app manifest (imported, not read with fs).
import manifest from '../../public/assets/worlds/the-boys-room/manifest.json';
import { BOY_SHEET_SOURCE, BOY_SHEET_LAYOUT, boyFrame } from '../src/art/boy';

type BoyClip = { frames: number[] };

// Boy sheet animation frames: every clip of character:boy-sheet is an object clip whose
// frame indices are distinct and inside the sheet, and the grid cells behind those indices must differ.
describe('boyAnimationFrames', () => {
  const sheetEntry = manifest.assets.find((asset) => asset.id === 'character:boy-sheet');
  const animations = (sheetEntry?.animations ?? {}) as Record<string, BoyClip>;
  const frameCount = (sheetEntry?.frames as { frameCount: number } | undefined)?.frameCount ?? -1;

  it('every boy animation has pairwise distinct frames', () => {
    // Given the committed character:boy-sheet manifest entry
    expect(sheetEntry, 'character:boy-sheet entry').toBeDefined();
    expect(Object.keys(animations).length, 'character:boy-sheet animations').toBeGreaterThan(0);
    // Then each animation's object clip lists distinct frame indices inside 0..frameCount-1
    for (const [name, clip] of Object.entries(animations)) {
      const frames = clip.frames;
      expect(Array.isArray(frames), `${name} clip has a frames list`).toBe(true);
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
    for (const [name, clip] of Object.entries(animations)) {
      const cells = clip.frames.map((index) => {
        expect(grid[index], `${name} index ${index} has a grid cell`).toBeDefined();
        return JSON.stringify(grid[index]);
      });
      expect(new Set(cells).size, `${name} has identical grid cells`).toBe(cells.length);
    }
  });

  it('every boy animation frame built with boyFrame is pairwise distinct', () => {
    // Given the boy sheet cells built with boyFrame from art/boy.ts, one per sheet index
    // (idle from boyFrame('idle'), walk and interact from boyFrame(pose, step) with step = position in the layout)
    const cellFor = (pose: keyof typeof BOY_SHEET_LAYOUT, index: number) => {
      const step = BOY_SHEET_LAYOUT[pose].indexOf(index);
      expect(step, `${pose} index ${index} is in BOY_SHEET_LAYOUT`).toBeGreaterThanOrEqual(0);
      return pose === 'idle' ? boyFrame('idle')[step] : boyFrame(pose, step);
    };
    // Then for each animation, the boyFrame cells behind its frame indices are pairwise different as JSON strings
    for (const [name, clip] of Object.entries(animations)) {
      const pose = name as keyof typeof BOY_SHEET_LAYOUT;
      const cells = clip.frames.map((index) => JSON.stringify(cellFor(pose, index)));
      expect(new Set(cells).size, `${name} boyFrame cells are pairwise distinct`).toBe(cells.length);
    }
  });
});
