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

  it('indices are distinct and in range', () => {
    // Given the character:boy-sheet entry in the committed manifest
    expect(sheetEntry, 'character:boy-sheet entry').toBeDefined();
    // When each of the four clips is read
    for (const name of ['walk-left', 'walk-right', 'idle', 'interact']) {
      const frames = animations[name]?.frames;
      expect(Array.isArray(frames), `${name} clip has a frames list`).toBe(true);
      // Then no index repeats and every index lies between 0 and frames - 1
      expect(new Set(frames).size, `${name} has repeated indices`).toBe(frames.length);
      for (const index of frames) {
        expect(index >= 0 && index <= frameCount - 1, `${name} index ${index} outside 0..${frameCount - 1}`).toBe(true);
      }
    }
  });

  it('idle frames breathe by two pixels', () => {
    // Given the boy sheet grids built by boy.ts, idle frame 0 and idle frame 1
    const frame0 = BOY_SHEET_SOURCE.frames[0];
    const frame1 = BOY_SHEET_SOURCE.frames[1];
    // Then the top opaque row of the torso and head sits at least 2 rows higher in frame 1
    const topOpaqueRow = (grid: number[][]) => grid.findIndex((row, y) => y <= 18 && row.some((cell) => cell !== 0));
    const top0 = topOpaqueRow(frame0);
    const top1 = topOpaqueRow(frame1);
    expect(top0, 'idle frame 0 has an opaque head row').toBeGreaterThanOrEqual(0);
    expect(top1, 'idle frame 1 has an opaque head row').toBeGreaterThanOrEqual(0);
    expect(top0 - top1, `idle breath shift was ${top0 - top1} rows`).toBeGreaterThanOrEqual(2);
  });

  it('interact frames differ', () => {
    // Given the boy sheet grids for interact frames 10, 11 and 12
    const grids = [10, 11, 12].map((index) => JSON.stringify(BOY_SHEET_SOURCE.frames[index]));
    // Then each pair of interact grids is not equal
    expect(grids[0] !== grids[1], 'interact 10 vs 11 are equal').toBe(true);
    expect(grids[1] !== grids[2], 'interact 11 vs 12 are equal').toBe(true);
    expect(grids[0] !== grids[2], 'interact 10 vs 12 are equal').toBe(true);
  });

  it('walk frames are distinct', () => {
    // Given the boy sheet grids for walk-left frames 6 to 9 and walk-right frames 2 to 5
    const walkLeft = [6, 7, 8, 9].map((index) => JSON.stringify(BOY_SHEET_SOURCE.frames[index]));
    const walkRight = [2, 3, 4, 5].map((index) => JSON.stringify(BOY_SHEET_SOURCE.frames[index]));
    // Then each side holds four pairwise different grids
    expect(new Set(walkLeft).size, 'walk-left grids are not four distinct grids').toBe(4);
    expect(new Set(walkRight).size, 'walk-right grids are not four distinct grids').toBe(4);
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
