import { describe, expect, it } from 'vitest';
import { parseManifest } from '@game/assets/manifest';
import { BOY_SHEET_SOURCE } from '../src/art/boy';
import { generateAssets } from '../src/lib/generateAssets';
import { PALETTE } from '../src/lib/palette';

describe('character:boy-sheet manifest', () => {
  // Generates only the boy sheet source with the shipped palette and returns its manifest entry.
  const boySheetEntry = () => {
    const { entries } = generateAssets([BOY_SHEET_SOURCE], PALETTE);
    const entry = entries.find((e) => e.id === 'character:boy-sheet');
    if (!entry) throw new Error('character:boy-sheet entry was not generated');
    return entry;
  };

  it('resolves every animation index to an integer frame in 0 through frames.length minus 1', () => {
    // Given the character:boy-sheet entry and its source frames,
    // when each animation's frame indices are checked,
    // then every index is an integer inside the range of the frames array.
    const entry = boySheetEntry();
    const frameCount = BOY_SHEET_SOURCE.frames.length;
    const animations = entry.animations ?? {};

    expect(Object.keys(animations).length).toBeGreaterThan(0);
    for (const [name, clip] of Object.entries(animations)) {
      for (const index of clip.frames) {
        expect(Number.isInteger(index), `${name} index ${index} is an integer`).toBe(true);
        expect(index >= 0 && index <= frameCount - 1, `${name} index ${index} is in range`).toBe(true);
      }
    }
  });

  it('gives every animation pairwise distinct frame grids', () => {
    // Given the character:boy-sheet source frames and its animations,
    // when the grids that each animation plays are compared pairwise,
    // then no two frames within the same animation are identical.
    const entry = boySheetEntry();
    const frames = BOY_SHEET_SOURCE.frames;

    for (const [name, clip] of Object.entries(entry.animations ?? {})) {
      const keys = clip.frames.map((index) => JSON.stringify(frames[index]));
      const distinct = new Set(keys);
      expect(distinct.size, `${name} frames are pairwise distinct`).toBe(keys.length);
    }
  });

  it('parses through parseManifest with no issues', () => {
    // Given the character:boy-sheet entry wrapped in a version 1 manifest,
    // when parseManifest validates it,
    // then the result is ok and reports an empty issues list.
    const result = parseManifest({ version: 1, assets: [boySheetEntry()] });

    expect(result.ok ? [] : result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });
});
