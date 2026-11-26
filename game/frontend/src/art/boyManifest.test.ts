// UNIT-341 (REQ-168): the committed manifest lists exactly the four boy clips.
// Reads the real manifest.json through a static import; nothing is mocked and the app is not started.

import { describe, it, expect } from 'vitest';
import manifest from '../../../public/assets/worlds/the-boys-room/manifest.json';

type ManifestAsset = { id: string; animations?: Record<string, { frames: number[] }> };

const entry = (manifest.assets as ManifestAsset[]).find((asset) => asset.id === 'character:boy-sheet');

describe('boy sheet manifest entry (REQ-168)', () => {
  it('manifest lists four clips', () => {
    // Given the character:boy-sheet entry in manifest.json,
    // When its animations are read,
    // Then they are exactly idle [0,1], walk-left [6,7,8,9], walk-right [2,3,4,5] and interact [10,11,12], with no other keys.
    expect(entry, 'character:boy-sheet entry in manifest.json').toBeDefined();
    expect(entry!.animations).toEqual({
      idle: { frames: [0, 1] },
      'walk-left': { frames: [6, 7, 8, 9] },
      'walk-right': { frames: [2, 3, 4, 5] },
      interact: { frames: [10, 11, 12] },
    });
  });

  it('manifest clip names are exactly the four expected names', () => {
    // Given the character:boy-sheet entry in manifest.json,
    // When its animation keys are listed,
    // Then the keys are idle, interact, walk-left and walk-right and nothing else.
    expect(Object.keys(entry!.animations ?? {}).sort()).toEqual(['idle', 'interact', 'walk-left', 'walk-right']);
  });
});
