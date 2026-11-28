import { describe, expect, it } from 'vitest';
import { parseManifest } from '@game/assets/manifest';
import manifest from '../../public/assets/worlds/the-boys-room/manifest.json';
import { BOY_SHEET_SOURCE, BREATH, IDLE_TORSO_HEAD_ROWS } from '../src/art/boy';
import { BODY_BOTTOM_ROW, boyIdleFrames } from '../src/art/boyIdle';
import { boyInteractFrames } from '../src/art/boyInteract';
import { BODY_MATERIALS } from '../src/art/boyBody';
import { CAP_COLOR, LOGO_INDIGO, LOGO_ORANGE, LOGO_VIOLET } from '../src/art/boyCap';
import { BOY_CLIPS, BOY_SHEET_CLIPS } from '../scripts/boyClips';
import { generateAssets } from '../src/lib/generateAssets';
import { gridToRgba } from '../src/lib/gridToRgba';
import { PALETTE } from '../src/lib/palette';

// Reads a boy sheet animation as an object clip and returns its frame indices.
// Fails if the source still carries a bare frame list, so the object clip shape is asserted.
const boyClipFrames = (name: string): number[] => {
  const clip = BOY_SHEET_SOURCE.animations?.[name];
  if (!clip || Array.isArray(clip)) throw new Error(`${name} must be an object clip with frames`);
  return clip.frames;
};

// Generates only the boy sheet source with the shipped palette and returns its manifest entry.
const boySheetEntry = () => {
  const { entries } = generateAssets([BOY_SHEET_SOURCE], PALETTE);
  const entry = entries.find((e) => e.id === 'character:boy-sheet');
  if (!entry) throw new Error('character:boy-sheet entry was not generated');
  return entry;
};

describe('character:boy-sheet manifest', () => {
  it('resolves every animation index to an integer frame in 0 through frames.length minus 1', () => {
    // Given the character:boy-sheet entry and its source frames,
    // when each animation's frame indices are checked,
    // then every index is an integer inside the range of the frames array.
    const entry = boySheetEntry();
    const frameCount = BOY_SHEET_SOURCE.frames.length;
    const animations = entry.animations ?? {};

    expect(Object.keys(animations).length).toBeGreaterThan(0);
    for (const [name, clip] of Object.entries(animations)) {
      for (const index of clip.frames) {
        expect(Number.isInteger(index), `${name} index ${index} is an integer`).toBe(true);
        expect(index >= 0 && index <= frameCount - 1, `${name} index ${index} is in range`).toBe(true);
      }
    }
  });

  it('gives every animation pairwise distinct frame grids', () => {
    // Given the character:boy-sheet source frames and its animations,
    // when the grids that each animation plays are compared pairwise,
    // then no two frames within the same animation are identical.
    const entry = boySheetEntry();
    const frames = BOY_SHEET_SOURCE.frames;

    for (const [name, clip] of Object.entries(entry.animations ?? {})) {
      const keys = clip.frames.map((index) => JSON.stringify(frames[index]));
      const distinct = new Set(keys);
      expect(distinct.size, `${name} frames are pairwise distinct`).toBe(keys.length);
    }
  });

  it('parses through parseManifest with no issues', () => {
    // Given the character:boy-sheet entry wrapped in a version 1 manifest,
    // when parseManifest validates it,
    // then the result is ok and reports an empty issues list.
    const result = parseManifest({ version: 1, assets: [boySheetEntry()] });

    expect(result.ok ? [] : result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });
});

describe('mod: boySheetManifest transparency', () => {
  const FRAME_W = 32;
  const FRAME_H = 48;

  it('gives alpha 0 at all four corners of each of the 13 sheet frames', () => {
    // Given the character:boy-sheet source rendered by generateAssets with the shipped palette,
    // when the sheet is converted with gridToRgba and the four corner pixels of each 32x48 frame are read,
    // then every corner (0,0), (31,0), (0,47) and (31,47) of all 13 frames has alpha 0.
    const { entries } = generateAssets([BOY_SHEET_SOURCE], PALETTE);
    const entry = entries.find((e) => e.id === 'character:boy-sheet');
    expect(entry, 'character:boy-sheet entry').toBeDefined();
    expect(entry?.frames?.frameCount).toBe(13);

    const frames = BOY_SHEET_SOURCE.frames;
    expect(frames.length).toBe(13);
    // Lay the 13 frames side by side as one sheet grid, then convert it with gridToRgba.
    const sheetGrid = Array.from({ length: FRAME_H }, (_, y) => frames.flatMap((frame) => frame[y]));
    const sheet = gridToRgba(sheetGrid, PALETTE);
    expect(sheet.width).toBe(FRAME_W * 13);
    expect(sheet.height).toBe(FRAME_H);

    frames.forEach((_, index) => {
      const x0 = index * FRAME_W;
      const corners: Array<[string, number, number]> = [
        ['top-left', x0, 0],
        ['top-right', x0 + FRAME_W - 1, 0],
        ['bottom-left', x0, FRAME_H - 1],
        ['bottom-right', x0 + FRAME_W - 1, FRAME_H - 1],
      ];
      for (const [label, x, y] of corners) {
        const alpha = sheet.data[(y * sheet.width + x) * 4 + 3];
        expect(alpha, `frame ${index} ${label} corner (${x - x0},${y}) alpha`).toBe(0);
      }
    });
  });

  it('keeps the entry path, 32x48 frames, 13 frames and the BOY_CLIPS animations', () => {
    // Given the character:boy-sheet entry rendered by generateAssets,
    // when its path, frame size, frame count and animations are read,
    // then the path is worlds/the-boys-room/characters/boy-sheet.png, frames are 32x48, there are 13,
    // and the animations equal BOY_CLIPS.
    const entry = boySheetEntry();

    expect(entry.path).toBe('worlds/the-boys-room/characters/boy-sheet.png');
    expect(entry.frames?.frameWidth).toBe(FRAME_W);
    expect(entry.frames?.frameHeight).toBe(FRAME_H);
    expect(entry.frames?.frameCount).toBe(13);
    expect(entry.animations).toEqual(BOY_CLIPS);
  });
});

describe('character:boy-sheet animations', () => {
  const EXPECTED_KEYS = ['walk-left', 'walk-right', 'idle', 'interact'];

  it('character:boy-sheet lists the four animations', () => {
    // Given the committed manifest.json and its character:boy-sheet entry,
    // when parseManifest validates the manifest and the entry's animation keys are read,
    // then the keys are exactly walk-left, walk-right, idle and interact,
    // and every frame index is an integer in 0 through 12.
    const result = parseManifest(manifest);
    expect(result.ok ? [] : result.errors).toEqual([]);
    if (!result.ok) return;

    const entry = result.data.assets.find((asset) => asset.id === 'character:boy-sheet');
    expect(entry, 'character:boy-sheet entry').toBeDefined();
    const animations = entry?.animations ?? {};

    expect(Object.keys(animations).sort()).toEqual([...EXPECTED_KEYS].sort());
    expect(animations.idle?.frames).toEqual([0, 1]);
    expect(animations['walk-left']?.frames).toEqual([6, 7, 8, 9]);
    expect(animations['walk-right']?.frames).toEqual([2, 3, 4, 5]);
    expect(animations.interact?.frames).toEqual([10, 11, 12]);
    for (const [name, clip] of Object.entries(animations)) {
      for (const index of clip.frames) {
        expect(Number.isInteger(index), `${name} index ${index} is an integer`).toBe(true);
        expect(index >= 0 && index <= 12, `${name} index ${index} is in range 0-12`).toBe(true);
      }
    }
  });

  it('character:boy-sheet every animation has pairwise distinct frames', () => {
    // Given the boy sheet source frames and the animations in the manifest entry,
    // when the grids each animation plays are compared pairwise,
    // then every pair of frames within walk-left, walk-right, idle and interact differs.
    const entry = boySheetEntry();
    const frames = BOY_SHEET_SOURCE.frames;

    for (const name of EXPECTED_KEYS) {
      const clip = entry.animations?.[name];
      expect(clip, `${name} clip`).toBeDefined();
      const grids = (clip?.frames ?? []).map((index) => JSON.stringify(frames[index]));
      for (let i = 0; i < grids.length; i++) {
        for (let j = i + 1; j < grids.length; j++) {
          expect(grids[i] !== grids[j], `${name} frames ${i} and ${j} differ`).toBe(true);
        }
      }
    }
  });

  it('character:boy-sheet idle frame 1 is idle frame 0 shifted up by BREATH', () => {
    // Given idle frame 0 and idle frame 1 from the boy sheet (sheet indices 8 and 9),
    // when each torso and head row of frame 1 is compared with frame 0 moved up by BREATH rows,
    // then frame1[row] equals frame0[row + BREATH], and every other body row equals frame 0 column by column.
    const idle = boyClipFrames('idle');
    const frames = BOY_SHEET_SOURCE.frames;
    const idleIndex0 = idle[0];
    const idleIndex1 = idle[1];
    if (idleIndex0 === undefined || idleIndex1 === undefined) throw new Error('missing idle frame indices');
    const idle0 = frames[idleIndex0];
    const idle1 = frames[idleIndex1];
    if (!idle0 || !idle1) throw new Error('missing idle frame in boy sheet');
    expect(idle0, 'idle frame 0').toBeDefined();
    expect(idle1, 'idle frame 1').toBeDefined();

    for (const row of IDLE_TORSO_HEAD_ROWS) {
      for (let x = 0; x < idle0[row + BREATH].length; x++) {
        expect(idle1[row][x], `row ${row} column ${x}`).toBe(idle0[row + BREATH][x]);
      }
    }
    for (let y = 0; y <= BODY_BOTTOM_ROW; y++) {
      if (IDLE_TORSO_HEAD_ROWS.includes(y)) continue;
      for (let x = 0; x < idle0[y].length; x++) {
        expect(idle1[y][x], `row ${y} column ${x}`).toBe(idle0[y][x]);
      }
    }
  });

  it('character:boy-sheet interact has 3 pairwise distinct frames', () => {
    // Given the interact animation of the boy sheet,
    // when its frame indices are listed and its grids compared pairwise,
    // then there are exactly 3 frames and every pair differs.
    const interact = boyClipFrames('interact');
    expect(interact.length).toBe(3);

    const grids = interact.map((index: number) => JSON.stringify(BOY_SHEET_SOURCE.frames[index]));
    expect(new Set(grids).size).toBe(3);
  });
});

// The cap pins the figure's top edge (row 0) and the shoes pin its bottom edge, so breath is measured on the face:
// the first row whose head columns (10-21) show skin.
const faceTopRow = (grid: number[][]): number => {
  const skin = BODY_MATERIALS.skin[1];
  return grid.findIndex((row) => row.slice(10, 22).includes(skin));
};

describe('character:boy-sheet breathing and interact frames', () => {
  it('idle frame 1 breathes: the face top rises by at least 2 rows from idle frame 0', () => {
    // Given idle frame 0 and idle frame 1 rendered from BOY_SHEET_SOURCE,
    // when the first face row of each frame is found,
    // then idle frame 1 starts at least 2 rows higher than idle frame 0.
    const idle = boyClipFrames('idle');
    const frames = BOY_SHEET_SOURCE.frames;
    const idle0 = frames[idle[0] ?? -1];
    const idle1 = frames[idle[1] ?? -1];
    if (!idle0 || !idle1) throw new Error('missing idle frame in boy sheet');

    const face0 = faceTopRow(idle0);
    const face1 = faceTopRow(idle1);
    expect(face0, 'idle frame 0 has a face row').toBeGreaterThanOrEqual(0);
    expect(face0 - face1, `idle face top rise (frame 0 row ${face0}, frame 1 row ${face1})`).toBeGreaterThanOrEqual(2);
  });

  it('interact frames 10, 11 and 12 each differ from every other interact frame', () => {
    // Given interact frames 10, 11 and 12 rendered from BOY_SHEET_SOURCE,
    // when each pair of those frames is compared,
    // then every pair is different.
    const frames = BOY_SHEET_SOURCE.frames;
    const pairs: Array<[number, number]> = [
      [10, 11],
      [10, 12],
      [11, 12],
    ];
    for (const [a, b] of pairs) {
      const left = frames[a];
      const right = frames[b];
      if (!left || !right) throw new Error(`missing interact frame ${a} or ${b}`);
      expect(JSON.stringify(left) !== JSON.stringify(right), `interact frames ${a} and ${b} differ`).toBe(true);
    }
  });
});

// Counts opaque pixels in a rendered grid whose RGB equals the hex colour, so the colour check reads real output.
const opaquePixelCount = (grid: number[][], hex: string): number => {
  const img = gridToRgba(grid);
  const [r, g, b] = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
  let count = 0;
  for (let o = 0; o < img.data.length; o += 4) {
    if (img.data[o + 3] === 255 && img.data[o] === r && img.data[o + 1] === g && img.data[o + 2] === b) count++;
  }
  return count;
};

describe('boy sheet idle and interact frames come from the new art', () => {
  const sheetFrames = BOY_SHEET_SOURCE.frames;
  const idleIndices = BOY_SHEET_CLIPS.idle;
  const interactIndices = BOY_SHEET_CLIPS.interact;

  it('the sheet has 13 frames of 32 by 48 pixels with the clip lengths from BOY_CLIPS', () => {
    // Given BOY_SHEET_SOURCE and the clips in BOY_CLIPS,
    // when the frame count, frame size and clip lengths are read,
    // then there are 13 frames of 32x48, idle has 2, walk-right 4, walk-left 4 and interact 3 frames.
    expect(sheetFrames.length).toBe(13);
    for (const [index, grid] of sheetFrames.entries()) {
      expect(grid.length, `sheet frame ${index} height`).toBe(48);
      for (const row of grid) expect(row.length, `sheet frame ${index} width`).toBe(32);
    }
    expect(BOY_CLIPS.idle.frames.length).toBe(2);
    expect(BOY_CLIPS['walk-right'].frames.length).toBe(4);
    expect(BOY_CLIPS['walk-left'].frames.length).toBe(4);
    expect(BOY_CLIPS.interact.frames.length).toBe(3);
  });

  it('BOY_SHEET_CLIPS keeps idle 2, walk-right 4, walk-left 4 and interact 3 frames (REQ-273, UNIT-562)', () => {
    // Given the bare frame lists in BOY_SHEET_CLIPS,
    // when their lengths are read,
    // then idle has 2, walk-right 4, walk-left 4 and interact 3 frame indices.
    expect(BOY_SHEET_CLIPS.idle.length, 'BOY_SHEET_CLIPS idle length').toBe(2);
    expect(BOY_SHEET_CLIPS['walk-right'].length, 'BOY_SHEET_CLIPS walk-right length').toBe(4);
    expect(BOY_SHEET_CLIPS['walk-left'].length, 'BOY_SHEET_CLIPS walk-left length').toBe(4);
    expect(BOY_SHEET_CLIPS.interact.length, 'BOY_SHEET_CLIPS interact length').toBe(3);
  });

  it('sheet idle frames at the idle indices equal boyIdleFrames', () => {
    // Given the idle indices in BOY_SHEET_CLIPS and the idle grids from boyIdleFrames,
    // when the sheet frames at those indices are read,
    // then each one equals the matching idle grid.
    const expected = boyIdleFrames();
    expect(idleIndices.length).toBe(expected.length);
    idleIndices.forEach((sheetIndex, k) => {
      expect(sheetFrames[sheetIndex], `sheet frame ${sheetIndex} is idle frame ${k}`).toEqual(expected[k]);
    });
  });

  it('sheet interact frames at the interact indices equal boyInteractFrames', () => {
    // Given the interact indices in BOY_SHEET_CLIPS and the grids from boyInteractFrames,
    // when the sheet frames at those indices are read,
    // then each one equals the matching interact grid.
    const expected = boyInteractFrames();
    expect(interactIndices.length).toBe(expected.length);
    interactIndices.forEach((sheetIndex, k) => {
      expect(sheetFrames[sheetIndex], `sheet frame ${sheetIndex} is interact frame ${k}`).toEqual(expected[k]);
    });
  });

  it('each of the 5 idle and interact frames renders the cap and logo colours', () => {
    // Given the idle and interact sheet frames rendered with gridToRgba,
    // when each frame is checked for the cap and logo colours from boyCap.ts,
    // then every frame contains CAP_COLOR, LOGO_INDIGO, LOGO_VIOLET and LOGO_ORANGE.
    const frames = [...idleIndices, ...interactIndices];
    expect(frames.length).toBe(5);
    for (const sheetIndex of frames) {
      const grid = sheetFrames[sheetIndex];
      if (!grid) throw new Error(`missing sheet frame ${sheetIndex}`);
      for (const [name, hex] of [
        ['CAP_COLOR', CAP_COLOR],
        ['LOGO_INDIGO', LOGO_INDIGO],
        ['LOGO_VIOLET', LOGO_VIOLET],
        ['LOGO_ORANGE', LOGO_ORANGE],
      ] as const) {
        expect(opaquePixelCount(grid, hex), `sheet frame ${sheetIndex} contains ${name} ${hex}`).toBeGreaterThan(0);
      }
    }
  });
});
