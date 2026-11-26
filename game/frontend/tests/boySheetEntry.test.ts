import { describe, expect, it } from 'vitest';
import { parseManifest } from '@game/assets/manifest';
import manifest from '../../public/assets/worlds/the-boys-room/manifest.json';
import { BOY_SHEET_SOURCE } from '../src/art/boy';
import { generateAssets } from '../src/lib/generateAssets';
import { PALETTE } from '../src/lib/palette';

const BOY_ID = 'character:boy-sheet';

// The four clips the intent requires, as frame lists.
const EXPECTED_FRAMES: Record<string, number[]> = {
  'walk-left': [6, 7, 8, 9],
  'walk-right': [2, 3, 4, 5],
  idle: [0, 1],
  interact: [10, 11, 12],
};

// An animation may be a bare frame list or a { frames } object; return its frame list.
const toFrameList = (clip: unknown): number[] => {
  if (Array.isArray(clip)) return clip as number[];
  if (clip && typeof clip === 'object' && Array.isArray((clip as { frames?: unknown }).frames)) {
    return (clip as { frames: number[] }).frames;
  }
  throw new Error(`animation is neither a frame list nor a { frames } object: ${JSON.stringify(clip)}`);
};

describe('character:boy-sheet entry', () => {
  it('merges four clips into the generated entry with the intent frame lists', () => {
    // Given the in-memory boy sheet source,
    // when generateAssets builds the manifest entries,
    // then the character:boy-sheet entry has exactly the four clips with the intent frame lists.
    const { entries } = generateAssets([BOY_SHEET_SOURCE], PALETTE);
    const entry = entries.find((e) => e.id === BOY_ID);
    if (!entry) throw new Error(`${BOY_ID} entry was not generated`);

    const animations = entry.animations ?? {};
    const actual: Record<string, number[]> = {};
    for (const [name, clip] of Object.entries(animations)) {
      actual[name] = toFrameList(clip);
    }

    expect(Object.keys(actual).sort()).toEqual(['idle', 'interact', 'walk-left', 'walk-right']);
    expect(actual).toEqual(EXPECTED_FRAMES);
  });

  it('parses without issues for the committed boy sheet entry', () => {
    // Given the committed the-boys-room manifest.json,
    // when parseManifest validates it,
    // then no issue is reported for the character:boy-sheet entry.
    const index = manifest.assets.findIndex((asset) => asset.id === BOY_ID);
    expect(index).toBeGreaterThanOrEqual(0);

    const result = parseManifest(manifest);
    const issues = result.ok ? [] : result.errors;
    const boyPrefix = `assets.${index}.`;
    const boyIssues = issues.filter((issue) => issue.path === `assets.${index}` || issue.path.startsWith(boyPrefix));

    expect(boyIssues).toEqual([]);
  });
});
