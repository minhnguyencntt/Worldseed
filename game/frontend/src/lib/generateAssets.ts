import { parseAsset, type AssetEntry } from '@game/assets/manifest';
import { BOY_SHEET_SOURCE } from '../art/boy';
import type { ArtSource } from '../art/sources';
import type { Grid } from '../art/types';
import { encodePng } from './pngEncode';
import { alphaGridToRgba, gridToRgba, TRANSPARENT_INDEX } from './gridToRgba';
import { PALETTE } from './palette';
import { buildSpriteSheet } from './spriteSheet';

const BOY_SHEET_PNG = 'worlds/the-boys-room/characters/boy-sheet.png';

// buildSpriteSheet requires equal frame sizes. Boy sheet frames are already one 32×48 cell;
// shorter grids are padded up to the largest cell.
function padGrid(grid: Grid, width: number, height: number): Grid {
  return Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => grid[y]?.[x] ?? TRANSPARENT_INDEX),
  );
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

export type ManifestEntry = AssetEntry & { animations?: AssetEntry['animations'] };

// Entry as built from an ArtSource: clips may be bare frame lists or parsed defs.
type EntryInput = Omit<ManifestEntry, 'animations'> & { animations?: NonNullable<ArtSource['animations']> };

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
  const accept = (entry: EntryInput): ManifestEntry => {
    const result = parseAsset(entry);
    if (!result.ok) {
      throw new Error(
        `invalid manifest entry ${entry.id}: ` +
          result.errors.map((e) => `${e.path}: ${e.message}`).join('; '),
      );
    }
    // A source with no clips must not grow an animations field.
    if (entry.animations === undefined) {
      const { animations: _animations, ...rest } = result.data;
      return rest;
    }
    // The parse only validates the clips; keep the shape the source emitted (bare frame lists stay lists).
    return { ...result.data, animations: entry.animations } as ManifestEntry;
  };

  for (const source of sources) {
    if (source.alphaTexture) {
      const rgba = alphaGridToRgba(source.alphaTexture.alpha, source.alphaTexture.color);
      const dimensions = {
        width: source.alphaTexture.alpha.width,
        height: source.alphaTexture.alpha.height,
      };
      files.push({ path: source.path, bytes: encodePng(rgba) });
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
      continue;
    }

    const sheet = renderFrames(source.frames ?? [], palette);
    const dimensions = { width: sheet.width, height: sheet.height };
    files.push({ path: source.path, bytes: encodePng(sheet) });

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
          ...(source.animations ? { animations: source.animations } : {}),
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
    files.push({ path: BOY_SHEET_PNG, bytes: encodePng(renderFrames(BOY_SHEET_SOURCE.frames ?? [], palette)) });
  }

  return { files, entries };
}

// Returns a new manifest: an entry whose id matches an existing asset replaces it in place,
// unmatched entries are appended in order, and all other assets are kept unchanged.
export function mergeManifest<M extends { version: number; assets: { id: string }[] }>(
  manifest: M,
  entries: readonly ManifestEntry[],
): M {
  const incoming = new Map<string, ManifestEntry>();
  for (const entry of entries) incoming.set(entry.id, entry);

  const existingIds = new Set(manifest.assets.map((asset) => asset.id));
  const replaced = manifest.assets.map((asset) => {
    const next = incoming.get(asset.id);
    if (!next) return asset;
    const existing = asset as unknown as ManifestEntry;
    // Incoming clips replace existing ones; an entry with none keeps the clips already stored.
    const merged = { ...existing, ...next, animations: next.animations ?? existing.animations };
    return merged as unknown as (typeof manifest.assets)[number];
  });
  const appended = [...incoming.values()].filter((entry) => !existingIds.has(entry.id));

  return { ...manifest, assets: [...replaced, ...appended] } as M;
}
