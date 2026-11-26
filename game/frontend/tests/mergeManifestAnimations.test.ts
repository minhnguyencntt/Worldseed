import { describe, it, expect } from 'vitest';
import { mergeManifest, type ManifestEntry } from '../src/lib/generateAssets';
import type { AssetEntry } from '@game/assets/manifest';

// Pure in-memory manifests: no filesystem, no network.
const BOY_ID = 'characters/boy';

const boyEntryWithoutAnimations = (): ManifestEntry => ({
  id: BOY_ID,
  path: 'characters/boy.png',
  type: 'spritesheet',
  dimensions: { width: 256, height: 48 },
  frames: { frameWidth: 32, frameHeight: 48, frameCount: 8 },
});

// Typed with the manifest schema's animation type. Each clip carries the timing the schema
// gives a bare frame list (see LIST_CLIP_TIMING in game/src/assets/manifest/schema.ts).
const BOY_ANIMATIONS: NonNullable<AssetEntry['animations']> = {
  'walk-left': { frames: [6, 7, 8, 9], frameRate: 10, repeat: -1 },
  'walk-right': { frames: [2, 3, 4, 5], frameRate: 10, repeat: -1 },
  idle: { frames: [0, 1], frameRate: 4, repeat: -1 },
  interact: { frames: [10, 11, 12], frameRate: 8, repeat: 0 },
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
