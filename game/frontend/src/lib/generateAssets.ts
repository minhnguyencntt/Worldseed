import { parseAsset, type AssetEntry } from '@game/assets/manifest';
import { BOY_SHEET_LAYOUT, BOY_SHEET_SOURCE } from '../art/boy';
import type { ArtSource } from '../art/sources';
import type { Grid } from '../art/types';
import { encodePng } from './pngEncode';
import { gridToRgba } from './gridToRgba';
import { PALETTE } from './palette';
import { buildSpriteSheet } from './spriteSheet';

const BOY_SHEET_PNG = 'worlds/the-boys-room/characters/boy-sheet.png';

// Walk frames are 32×32 and idle/interact frames are 32×48. Pad to one cell so
// buildSpriteSheet, which requires equal frame sizes, can pack the combined sheet.
function padGrid(grid: Grid, width: number, height: number): Grid {
  return Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => grid[y]?.[x] ?? 0));
}

function normalizeFrames(frames: readonly Grid[]): readonly Grid[] {
  if (frames.length === 0) return frames;
  const height = frames[0].length;
  const width = frames[0][0]?.length ?? 0;
  if (frames.every((grid) => grid.length === height && (grid[0]?.length ?? 0) === width)) return frames;
  const maxHeight = Math.max(...frames.map((grid) => grid.length));
  const maxWidth = Math.max(...frames.map((grid) => grid[0]?.length ?? 0));
  return frames.map((grid) => padGrid(grid, maxWidth, maxHeight));
}

function renderFrames(frames: readonly Grid[], palette: readonly string[]) {
  return buildSpriteSheet(normalizeFrames(frames).map((grid) => gridToRgba(grid, palette)));
}

// AnimationDef.frames is a non-empty tuple; a layout range must not be empty.
function clipFrames(indices: readonly number[]): [number, ...number[]] {
  const [first, ...rest] = indices;
  if (first === undefined) throw new Error('boy sheet animation has no frames');
  return [first, ...rest];
}

export type ManifestEntry = AssetEntry;

export interface GeneratedFile {
  path: string;
  bytes: Uint8Array;
}

export interface GeneratedAssets {
  files: GeneratedFile[];
  entries: ManifestEntry[];
}

// Renders every source to a PNG (one frame, or a horizontal sprite sheet for several frames)
// and describes each output as a manifest entry. Pure: no I/O, no clock.
export function generateAssets(sources: readonly ArtSource[], palette: readonly string[] = PALETTE): GeneratedAssets {
  const files: GeneratedFile[] = [];
  const entries: ManifestEntry[] = [];

  // Validates a built entry with parseAsset and throws a readable error on failure.
  const accept = (entry: ManifestEntry): ManifestEntry => {
    const result = parseAsset(entry);
    if (!result.ok) {
      throw new Error(
        `invalid manifest entry ${entry.id}: ` +
          result.errors.map((e) => `${e.path}: ${e.message}`).join('; '),
      );
    }
    return result.data;
  };

  for (const source of sources) {
    const sheet = renderFrames(source.frames, palette);
    const dimensions = { width: sheet.width, height: sheet.height };
    files.push({ path: source.path, bytes: encodePng(sheet) });

    // character:boy-sheet lists indices 0-12 (frameCount) and the four clips.
    // The manifest schema stores clip indices on AnimationDef.frames, not as a bare number list.
    if (source.id === BOY_SHEET_SOURCE.id) {
      entries.push(
        accept({
          id: 'character:boy-sheet',
          path: BOY_SHEET_PNG,
          type: 'spritesheet',
          dimensions,
          frames: {
            frameWidth: sheet.frameWidth,
            frameHeight: sheet.frameHeight,
            frameCount: sheet.frameCount,
          },
          animations: {
            'walk-left': { frames: clipFrames(BOY_SHEET_LAYOUT['walk-left']), frameRate: 10, repeat: -1 },
            'walk-right': { frames: clipFrames(BOY_SHEET_LAYOUT['walk-right']), frameRate: 10, repeat: -1 },
            idle: { frames: clipFrames(BOY_SHEET_LAYOUT.idle), frameRate: 4, repeat: -1 },
            interact: { frames: clipFrames(BOY_SHEET_LAYOUT.interact), frameRate: 8, repeat: 0 },
          },
          ...(source.origin ? { origin: source.origin } : {}),
        }),
      );
    } else if (sheet.frameCount > 1) {
      entries.push(
        accept({
          id: source.id,
          path: source.path,
          type: 'spritesheet',
          dimensions,
          frames: {
            frameWidth: sheet.frameWidth,
            frameHeight: sheet.frameHeight,
            frameCount: sheet.frameCount,
          },
          ...(source.animations ? { animations: source.animations } : {}),
          ...(source.origin ? { origin: source.origin } : {}),
        }),
      );
    } else {
      entries.push(
        accept({
          id: source.id,
          path: source.path,
          type: 'image',
          dimensions,
          ...(source.animations ? { animations: source.animations } : {}),
          ...(source.origin ? { origin: source.origin } : {}),
        }),
      );
    }
  }

  if (!files.some((file) => file.path === BOY_SHEET_PNG)) {
    files.push({ path: BOY_SHEET_PNG, bytes: encodePng(renderFrames(BOY_SHEET_SOURCE.frames, palette)) });
  }

  return { files, entries };
}

// Returns a new manifest: an entry whose id matches an existing asset replaces it in place,
// unmatched entries are appended in order, and all other assets are kept unchanged.
export function mergeManifest<M extends { version: number; assets: ManifestEntry[] }>(
  manifest: M,
  entries: readonly ManifestEntry[],
): M {
  const incoming = new Map<string, ManifestEntry>();
  for (const entry of entries) incoming.set(entry.id, entry);

  const existingIds = new Set(manifest.assets.map((asset) => asset.id));
  const replaced = manifest.assets.map((asset) => incoming.get(asset.id) ?? asset);
  const appended = [...incoming.values()].filter((entry) => !existingIds.has(entry.id));

  return { ...manifest, assets: [...replaced, ...appended] };
}
