import { describe, it, expect } from 'vitest';
import { runGenerateArt, type ArtIo } from '../scripts/generateArt';

const ASSETS_ROOT = 'public/assets';
const MANIFEST_PATH = 'public/assets/worlds/the-boys-room/manifest.json';

// The committed character:boy-sheet entry from game/public/assets/worlds/the-boys-room/manifest.json.
const BOY_SHEET_ENTRY = {
  id: 'character:boy-sheet',
  path: 'worlds/the-boys-room/characters/boy-sheet.png',
  type: 'spritesheet',
  dimensions: { width: 416, height: 48 },
  frames: { frameWidth: 32, frameHeight: 48, frameCount: 13 },
  animations: {
    idle: { frames: [0, 1] },
    'walk-left': { frames: [6, 7, 8, 9] },
    'walk-right': { frames: [2, 3, 4, 5] },
    interact: { frames: [10, 11, 12] },
  },
  origin: { x: 0.5, y: 1 },
};

// Stubbed io: writes land in a Map keyed by path; the only read returns the stored manifest text.
function stubIo(storedManifest: unknown) {
  const writes = new Map<string, Uint8Array | string>();
  const io: ArtIo = {
    assetsRoot: ASSETS_ROOT,
    manifestPath: MANIFEST_PATH,
    readText: (path: string): string => {
      if (path !== MANIFEST_PATH) throw new Error(`unexpected read: ${path}`);
      return JSON.stringify(storedManifest);
    },
    write: (path: string, data: Uint8Array | string): void => {
      writes.set(path, data);
    },
  };
  return { io, writes };
}

describe('generator skips the boy', () => {
  // Given a stored manifest holding the real boy sheet entry, When runGenerateArt runs with stubbed io,
  // Then no written path is under the characters/boy files.
  it('writes no file whose path contains characters/boy', () => {
    const { io, writes } = stubIo({ version: 1, assets: [BOY_SHEET_ENTRY] });

    runGenerateArt(io);

    expect(writes.size).toBeGreaterThan(0);
    const boyPaths = [...writes.keys()].filter((path) => path.includes('characters/boy'));
    expect(boyPaths).toEqual([]);
  });

  // Given the same stored manifest, When runGenerateArt writes the merged manifest,
  // Then the character:boy-sheet entry deep-equals the stored one.
  it('keeps the stored character:boy-sheet manifest entry deep-equal in the written manifest', () => {
    const { io, writes } = stubIo({ version: 1, assets: [BOY_SHEET_ENTRY] });

    runGenerateArt(io);

    const manifestText = writes.get(MANIFEST_PATH);
    expect(typeof manifestText).toBe('string');
    const manifest = JSON.parse(manifestText as string) as { assets: { id: string }[] };
    const boyEntry = manifest.assets.find((asset) => asset.id === 'character:boy-sheet');
    expect(boyEntry).toEqual(BOY_SHEET_ENTRY);
  });
});
