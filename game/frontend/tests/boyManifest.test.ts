import { describe, expect, it } from 'vitest';
import { parseManifest } from '@game/assets/manifest';
import manifest from '../../public/assets/worlds/the-boys-room/manifest.json';
import { BOY_PORTRAIT_SOURCE, BOY_SHEET_SOURCE, BOY_SOURCES } from '../src/art/boy';
import { CAP_COLOR, LOGO_INDIGO, LOGO_ORANGE, LOGO_VIOLET } from '../src/art/boyCap';
import { ART_SOURCES, type ArtSource } from '../src/art/sources';
import { generateAssets } from '../src/lib/generateAssets';
import { gridToRgba } from '../src/lib/gridToRgba';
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

describe('boy portrait is the capped boy', () => {
  // Shared helper: does an RGBA image contain an opaque pixel with this hex colour?
  const hasOpaqueColour = (image: { data: Uint8ClampedArray }, hex: string): boolean => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    for (let o = 0; o < image.data.length; o += 4) {
      if (image.data[o] === r && image.data[o + 1] === g && image.data[o + 2] === b && image.data[o + 3] === 255) {
        return true;
      }
    }
    return false;
  };

  it('renders the portrait as a 32x32 image', () => {
    // Given the BOY_PORTRAIT_SOURCE grid,
    // when it is converted with gridToRgba,
    // then the image is 32 pixels wide and 32 pixels high.
    const image = gridToRgba(BOY_PORTRAIT_SOURCE.frames[0], PALETTE);

    expect(image.width).toBe(32);
    expect(image.height).toBe(32);
  });

  it('leaves the four corner pixels of the portrait at alpha 0', () => {
    // Given the portrait rendered with gridToRgba,
    // when the four corner pixels are read,
    // then each has alpha 0 (transparent corners).
    const image = gridToRgba(BOY_PORTRAIT_SOURCE.frames[0], PALETTE);
    const corners: Array<[string, number, number]> = [
      ['top-left', 0, 0],
      ['top-right', image.width - 1, 0],
      ['bottom-left', 0, image.height - 1],
      ['bottom-right', image.width - 1, image.height - 1],
    ];
    for (const [label, x, y] of corners) {
      const alpha = image.data[(y * image.width + x) * 4 + 3];
      expect(alpha, `portrait ${label} corner alpha`).toBe(0);
    }
  });

  it('shows the cap colour and the three owl-logo colours somewhere in the portrait', () => {
    // Given the portrait rendered with gridToRgba,
    // when its opaque pixels are searched,
    // then CAP_COLOR, LOGO_INDIGO, LOGO_VIOLET and LOGO_ORANGE each occur at least once.
    const image = gridToRgba(BOY_PORTRAIT_SOURCE.frames[0], PALETTE);

    expect(hasOpaqueColour(image, CAP_COLOR), 'CAP_COLOR present').toBe(true);
    expect(hasOpaqueColour(image, LOGO_INDIGO), 'LOGO_INDIGO present').toBe(true);
    expect(hasOpaqueColour(image, LOGO_VIOLET), 'LOGO_VIOLET present').toBe(true);
    expect(hasOpaqueColour(image, LOGO_ORANGE), 'LOGO_ORANGE present').toBe(true);
  });
});

describe('boyManifest background test', () => {
  it('gives alpha 0 at the four corners of every frame of the manifest sheet entry', () => {
    // Given the committed character:boy-sheet manifest entry and the boy sheet source frames,
    // when the frame size and count come from the manifest and the sheet is converted with gridToRgba,
    // then the four corner pixels of every frame have alpha 0 (no opaque black background).
    const result = parseManifest(manifest);
    expect(result.ok ? [] : result.errors).toEqual([]);
    if (!result.ok) return;
    const sheetEntry = result.data.assets.find((asset) => asset.id === 'character:boy-sheet');
    expect(sheetEntry, 'character:boy-sheet entry').toBeDefined();
    const frameW = sheetEntry?.frames?.frameWidth ?? 0;
    const frameH = sheetEntry?.frames?.frameHeight ?? 0;
    const frameCount = sheetEntry?.frames?.frameCount ?? 0;
    expect(frameW).toBe(32);
    expect(frameH).toBe(48);
    expect(frameCount).toBe(13);

    const frames = BOY_SHEET_SOURCE.frames;
    const sheetGrid = Array.from({ length: frameH }, (_, y) => frames.flatMap((frame) => frame[y]));
    const sheet = gridToRgba(sheetGrid, PALETTE);

    for (let index = 0; index < frameCount; index++) {
      const x0 = index * frameW;
      const corners: Array<[string, number, number]> = [
        ['top-left', x0, 0],
        ['top-right', x0 + frameW - 1, 0],
        ['bottom-left', x0, frameH - 1],
        ['bottom-right', x0 + frameW - 1, frameH - 1],
      ];
      for (const [label, x, y] of corners) {
        const alpha = sheet.data[(y * sheet.width + x) * 4 + 3];
        expect(alpha, `frame ${index} ${label} corner alpha`).toBe(0);
      }
    }
  });
});
