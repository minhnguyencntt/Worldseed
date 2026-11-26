import { describe, it, expect } from 'vitest';
import { mergeManifest, type ManifestEntry } from '../src/lib/generateAssets';

// Pure in-memory manifests: no filesystem, no network.
const BOY_ID = 'characters/boy';

const boyEntryWithoutAnimations = (): ManifestEntry => ({
  id: BOY_ID,
  path: 'characters/boy.png',
  type: 'spritesheet',
  dimensions: { width: 256, height: 48 },
  frames: { frameWidth: 32, frameHeight: 48, frameCount: 8 },
});

const BOY_ANIMATIONS: Record<string, number[]> = {
  'walk-left': [6, 7, 8, 9],
  'walk-right': [2, 3, 4, 5],
  idle: [0, 1],
  interact: [10, 11, 12],
};

const manifestWith = (entry: ManifestEntry) => ({ version: 1 as const, assets: [entry] });

describe('mergeManifest animations', () => {
  // Given an existing boy entry without animations and an incoming entry carrying them,
  // the merged entry takes the incoming animations.
  describe('when the incoming boy entry has animations', () => {
    it('keeps incoming animations on the merged entry', () => {
      const existing = manifestWith(boyEntryWithoutAnimations());
      const incoming: ManifestEntry = { ...boyEntryWithoutAnimations(), animations: BOY_ANIMATIONS };

      const merged = mergeManifest(existing, [incoming]);
      const entry = merged.assets.find((asset) => asset.id === BOY_ID) as ManifestEntry;

      expect(entry.animations).toEqual(BOY_ANIMATIONS);
    });
  });

  // Given an existing boy entry with animations and an incoming entry without any,
  // the merged entry keeps the existing animations.
  describe('when the incoming boy entry has no animations', () => {
    it('keeps existing animations on the merged entry', () => {
      const existing = manifestWith({ ...boyEntryWithoutAnimations(), animations: BOY_ANIMATIONS });
      const incoming = boyEntryWithoutAnimations();

      const merged = mergeManifest(existing, [incoming]);
      const entry = merged.assets.find((asset) => asset.id === BOY_ID) as ManifestEntry;

      expect(entry.animations).toEqual(BOY_ANIMATIONS);
    });
  });
});
