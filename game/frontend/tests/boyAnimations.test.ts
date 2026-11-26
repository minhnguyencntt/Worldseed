import { describe, expect, it } from 'vitest';
import manifest from '../../public/assets/worlds/the-boys-room/manifest.json';
import { BOY_SHEET_SOURCE } from '../src/art/boy';

// The boy sheet entry as shipped in manifest.json. Read-only: the test never writes the file.
type BoyClip = { frames: number[] };

const boyEntry = (manifest as { assets: Array<{ id: string; frames?: { frameCount: number }; animations?: Record<string, BoyClip> }> })
  .assets.find((asset) => asset.id === 'character:boy-sheet');

const EXPECTED_FRAMES: Record<string, number[]> = {
  'walk-left': [6, 7, 8, 9],
  'walk-right': [2, 3, 4, 5],
  idle: [0, 1],
  interact: [10, 11, 12],
};

describe('character:boy-sheet manifest entry', () => {
  it('boy sheet entry lists the four animations', () => {
    // Given the character:boy-sheet entry in manifest.json,
    // when each animation's frames are read from its object clip,
    // then they equal walk-left [6,7,8,9], walk-right [2,3,4,5], idle [0,1] and interact [10,11,12].
    expect(boyEntry).toBeDefined();
    const animations = boyEntry?.animations ?? {};
    expect(Object.keys(animations).sort()).toEqual(Object.keys(EXPECTED_FRAMES).sort());
    for (const [name, frames] of Object.entries(EXPECTED_FRAMES)) {
      expect(animations[name]?.frames, `${name} frames`).toEqual(frames);
    }
  });

  it('every animation has pairwise distinct frames', () => {
    // Given the boy sheet frames rendered as BOY_SHEET_SOURCE renders them,
    // when each animation's frame indexes are resolved to grids and serialised,
    // then every index is below the frame count and each animation's grids are pairwise distinct.
    expect(boyEntry).toBeDefined();
    const frameCount = boyEntry?.frames?.frameCount ?? 0;
    const frames = BOY_SHEET_SOURCE.frames;

    for (const [name, clip] of Object.entries(boyEntry?.animations ?? {})) {
      const serialised: string[] = [];
      for (const index of clip.frames) {
        expect(index < frameCount, `${name} index ${index} is below frameCount ${frameCount}`).toBe(true);
        const grid = frames[index];
        expect(grid, `${name} index ${index} resolves to a grid`).toBeDefined();
        serialised.push(JSON.stringify(grid));
      }
      expect(new Set(serialised).size, `${name} frames are pairwise distinct`).toBe(clip.frames.length);
    }
  });
});
