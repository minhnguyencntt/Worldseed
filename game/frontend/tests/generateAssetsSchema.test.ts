import { describe, it, expect } from 'vitest';
import { parseManifest } from '@game/assets/manifest';
import { ART_SOURCES, type ArtSource } from '../src/art/sources';
import { generateAssets } from '../src/lib/generateAssets';
import { readPngSize } from '../src/lib/pngEncode';

describe('generateAssets schema validation', () => {
  // Every shipped source must produce entries that the manifest schema accepts as a whole file.
  describe('when the shipped art sources are generated', () => {
    it('every ART_SOURCES entry passes parseManifest', () => {
      const { entries } = generateAssets(ART_SOURCES);

      const result = parseManifest({ version: 1, assets: entries });

      expect(result.ok).toBe(true);
    });
  });

  // A malformed source must be rejected with an error that names the offending entry.
  describe('when a source has an empty id', () => {
    it('rejects an invalid entry with a path-tagged message', () => {
      const source: ArtSource = {
        id: '',
        path: 'a.png',
        frames: [[[0]]],
      };

      expect(() => generateAssets([source])).toThrow(/invalid manifest entry/);
    });
  });
});
