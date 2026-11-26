import { describe, expect, it } from 'vitest';
import { parseManifest } from '@game/assets/manifest';
import manifest from '../../public/assets/worlds/the-boys-room/manifest.json';
import { BOY_SOURCES } from '../src/art/boy';
import { ART_SOURCES, type ArtSource } from '../src/art/sources';
import { generateAssets } from '../src/lib/generateAssets';
import { PALETTE } from '../src/lib/palette';

describe('generateAssets generator animations and origin', () => {
  it('carries animations and origin from a source into its generated entry', () => {
    // Given a two-frame inline source with an idle animation and an origin,
    // when generateAssets renders it,
    // then the entry has the same animations and origin.
    const source: ArtSource = {
      id: 'test:two-frame',
      path: 'test/two-frame.png',
      frames: [
        [
          [0, 1],
          [1, 0],
        ],
        [
          [0, 0],
          [1, 1],
        ],
      ],
      animations: { idle: { frames: [0, 1], frameRate: 2, repeat: -1 } },
      origin: { x: 0.5, y: 1 },
    };

    const { entries } = generateAssets([source]);

    expect(entries).toHaveLength(1);
    expect(entries[0].animations).toEqual({ idle: { frames: [0, 1], frameRate: 2, repeat: -1 } });
    expect(entries[0].origin).toEqual({ x: 0.5, y: 1 });
  });

  it('omits animations and origin from the entry when the source does not define them', () => {
    // Given a single-frame inline source with no animations and no origin,
    // when generateAssets renders it,
    // then the entry has neither an 'animations' nor an 'origin' property.
    const source: ArtSource = {
      id: 'test:plain',
      path: 'test/plain.png',
      frames: [
        [
          [0, 1],
          [1, 0],
        ],
      ],
    };

    const { entries } = generateAssets([source]);

    expect(entries).toHaveLength(1);
    expect(entries[0]).not.toHaveProperty('animations');
    expect(entries[0]).not.toHaveProperty('origin');
  });

  it('registers character:boy-sheet and character:boy-portrait exactly once each in ART_SOURCES', () => {
    // Given the shipped ART_SOURCES list,
    // when the ids are counted,
    // then character:boy-sheet and character:boy-portrait each appear exactly once.
    const ids = ART_SOURCES.map((source) => source.id);

    expect(ids.filter((id) => id === 'character:boy-sheet')).toHaveLength(1);
    expect(ids.filter((id) => id === 'character:boy-portrait')).toHaveLength(1);
  });

  it('generates the boy sheet with 416x48 size, 13 frames and the walk-left, walk-right, idle and interact animations', () => {
    // Given the boy sources rendered by generateAssets,
    // when the character:boy-sheet entry is inspected,
    // then it is 416x48 with 13 frames, idle [0..1], walk-right [2..5], walk-left [6..9],
    // and interact [10..12]. The generator emits frames-only clips; timing is filled by the manifest parser.
    const { entries } = generateAssets(BOY_SOURCES);
    const sheet = entries.find((entry) => entry.id === 'character:boy-sheet');

    expect(sheet).toBeDefined();
    expect(sheet?.dimensions).toEqual({ width: 416, height: 48 });
    expect(sheet?.frames?.frameCount).toBe(13);
    expect(Object.keys(sheet?.animations ?? {}).sort()).toEqual(['idle', 'interact', 'walk-left', 'walk-right']);
    expect(sheet?.animations?.idle?.frames).toEqual([0, 1]);
    expect(sheet?.animations?.['walk-right']?.frames).toEqual([2, 3, 4, 5]);
    expect(sheet?.animations?.['walk-left']?.frames).toEqual([6, 7, 8, 9]);
    expect(sheet?.animations?.interact?.frames).toEqual([10, 11, 12]);
  });

  it('reads the committed manifest boy entry with exactly the four clips and their frames', () => {
    // Given the committed manifest.json and its character:boy-sheet entry,
    // when parseManifest validates the file and the entry's clips are read,
    // then the keys are exactly idle, walk-left, walk-right and interact,
    // with idle [0,1], walk-left [6,7,8,9], walk-right [2,3,4,5] and interact [10,11,12],
    // and each clip has a positive frameRate filled by the parser.
    const result = parseManifest(manifest);
    expect(result.ok ? [] : result.errors).toEqual([]);
    if (!result.ok) return;

    const entry = result.data.assets.find((asset) => asset.id === 'character:boy-sheet');
    const animations = entry?.animations ?? {};

    expect(Object.keys(animations).sort()).toEqual(['idle', 'interact', 'walk-left', 'walk-right']);
    expect(animations.idle?.frames).toEqual([0, 1]);
    expect(animations['walk-left']?.frames).toEqual([6, 7, 8, 9]);
    expect(animations['walk-right']?.frames).toEqual([2, 3, 4, 5]);
    expect(animations.interact?.frames).toEqual([10, 11, 12]);
    for (const clip of Object.values(animations)) {
      expect(clip.frameRate).toBeGreaterThan(0);
    }
  });

  it('leaves the committed manifest boy entry identical to the generator output', () => {
    // Given the boy sources rendered by generateAssets with the shipped palette,
    // when the character:boy-sheet entry is compared with the committed manifest.json entry,
    // then the two entries are equal, so running the generator produces no diff.
    const { entries } = generateAssets(BOY_SOURCES, PALETTE);
    const generated = entries.find((entry) => entry.id === 'character:boy-sheet');
    const committed = (manifest.assets as Array<{ id: string }>).find((asset) => asset.id === 'character:boy-sheet');

    expect(generated).toBeDefined();
    expect(committed).toEqual(generated);
  });

  it('generates the boy portrait with 32x32 dimensions', () => {
    // Given the boy sources rendered by generateAssets,
    // when the character:boy-portrait entry is inspected,
    // then its dimensions are 32x32.
    const { entries } = generateAssets(BOY_SOURCES);
    const portrait = entries.find((entry) => entry.id === 'character:boy-portrait');

    expect(portrait).toBeDefined();
    expect(portrait?.dimensions).toEqual({ width: 32, height: 32 });
  });

  it('produces boy entries that parse as a valid manifest', () => {
    // Given the boy entries produced by generateAssets,
    // when they are wrapped in a version 1 manifest and parsed,
    // then parseManifest reports ok.
    const { entries } = generateAssets(BOY_SOURCES);

    expect(parseManifest({ version: 1, assets: entries }).ok).toBe(true);
  });
});
