import { describe, it, expect } from 'vitest';
import { BOY_SHEET_SOURCE, BREATH, IDLE_TORSO_HEAD_ROWS, boyFrame } from '../src/art/boy';
import { BOY_WALK_FRAMES, BOY_LEG_ROWS, BOY_ARM_ROWS } from '../src/art/boyWalk';
import { boyIdleFrames } from '../src/art/boyIdle';
import { boyInteractFrames } from '../src/art/boyInteract';
import { ART_SOURCES } from '../src/art/sources';
import { generateAssets } from '../src/lib/generateAssets';
import { PALETTE } from '../src/lib/palette';
import { parseManifest } from '@game/assets/manifest';
import manifest from '../../public/assets/worlds/the-boys-room/manifest.json';
import { gridToRgba } from '../src/lib/gridToRgba';
import { BOY_SHEET_CLIPS } from '../scripts/boyClips';

// REQ-170: BOY_SHEET_CLIPS lists idle, walk-left, walk-right and interact with the intent frame lists.
describe('new: boy sheet clips', () => {
  // Given the exported BOY_SHEET_CLIPS from scripts/boyClips,
  // When its frame lists are read, Then idle is [0,1], walk-left [6,7,8,9], walk-right [2,3,4,5] and interact [10,11,12],
  // and the clip names are exactly those four.
  it('boy sheet clips use the four-clip shape', () => {
    expect(BOY_SHEET_CLIPS.idle).toEqual([0, 1]);
    expect(BOY_SHEET_CLIPS['walk-left']).toEqual([6, 7, 8, 9]);
    expect(BOY_SHEET_CLIPS['walk-right']).toEqual([2, 3, 4, 5]);
    expect(BOY_SHEET_CLIPS.interact).toEqual([10, 11, 12]);
    expect(Object.keys(BOY_SHEET_CLIPS)).toEqual(['idle', 'walk-left', 'walk-right', 'interact']);
  });

  // Given the walk-left and walk-right clips, When their frame indices are read,
  // Then each clip lists four distinct frame indices.
  it('walk-left and walk-right each list four distinct frame indices', () => {
    for (const name of ['walk-left', 'walk-right'] as const) {
      const frames = BOY_SHEET_CLIPS[name];
      expect(frames.length, `${name} frame count`).toBe(4);
      expect(new Set(frames).size, `${name} distinct frame indices`).toBe(4);
    }
  });
});

// UNIT-338: every animation of character:boy-sheet in the committed manifest.json must hold frames
// that are pairwise distinct when each frame is rendered to RGBA pixels from the boy sheet source.
describe('boy sheet distinct frames (UNIT-338)', () => {
  const sheetEntry = (manifest.assets as Array<{ id: string; animations?: Record<string, { frames: number[] }> }>).find(
    (asset) => asset.id === 'character:boy-sheet',
  );

  // Renders one sheet frame to a byte string of its RGBA pixels, so two frames compare by what is drawn.
  const renderBoyFrame = (index: number): string => {
    const grid = BOY_SHEET_SOURCE.frames[index];
    expect(grid, `boy sheet frame ${index} exists`).toBeDefined();
    const img = gridToRgba(grid);
    return `${img.width}x${img.height}:${Array.from(img.data).join(',')}`;
  };

  // Given the character:boy-sheet entry in manifest.json,
  // When every animation's frames are rendered from BOY_SHEET_SOURCE,
  // Then the frames of idle, walk-left, walk-right and interact are pairwise distinct grids.
  it('boy sheet distinct frames: every animation has pairwise distinct rendered frames', () => {
    expect(sheetEntry, 'character:boy-sheet entry in manifest.json').toBeDefined();
    const animations = sheetEntry!.animations ?? {};
    expect(Object.keys(animations).sort()).toEqual(['idle', 'interact', 'walk-left', 'walk-right']);
    for (const name of Object.keys(animations)) {
      const rendered = animations[name].frames.map((index) => renderBoyFrame(index));
      for (let i = 0; i < rendered.length; i++) {
        for (let j = i + 1; j < rendered.length; j++) {
          expect(
            rendered[i] !== rendered[j],
            `${name}: frame ${animations[name].frames[i]} and frame ${animations[name].frames[j]} are distinct`,
          ).toBe(true);
        }
      }
    }
  });
});


// Boy sheet spec (REQ-SG15-1): 13 frames, using only PALETTE indices.
// Frames 0-7 are walk poses and frames 8-12 are idle and interact poses; all are 48 rows by 32 columns.
const FRAME_COUNT = 13;
const WALK_FRAME_COUNT = 8;
const WALK_ROWS = 48;
const POSE_ROWS = 48;
const FRAME_COLUMNS = 32;
const expectedRows = (i: number) => (i < WALK_FRAME_COUNT ? WALK_ROWS : POSE_ROWS);

describe('new: boy sheet frames', () => {
  const frames = BOY_SHEET_SOURCE.frames;

  it('has 13 frames', () => {
    expect(frames.length).toBe(FRAME_COUNT);
  });

  it('walk, idle and interact frames are 48 rows, all 32 columns', () => {
    frames.forEach((frame, i) => {
      expect(frame.length, `frame ${i} row count`).toBe(expectedRows(i));
      frame.forEach((row, y) => {
        expect(row.length, `frame ${i} row ${y} column count`).toBe(FRAME_COLUMNS);
      });
    });
  });

  it('uses only palette indices', () => {
    const values = frames.flat(2);
    const expectedCells = frames.reduce((sum, _frame, i) => sum + expectedRows(i) * FRAME_COLUMNS, 0);
    expect(values.length).toBe(expectedCells);
    for (const v of values) {
      expect(Number.isInteger(v) && v >= 0 && v < PALETTE.length).toBe(true);
    }
  });

  it('idle, walk and interact frames differ', () => {
    const idle = JSON.stringify(frames[0]);
    const walk = JSON.stringify(frames[4]);
    const interact = JSON.stringify(frames[10]);
    expect(idle).not.toBe(walk);
    expect(walk).not.toBe(interact);
  });
});

// ACT-1 walk frames: walk-right is the horizontal mirror of walk-left, and walk-left poses 0 and 2
// differ in the leg and arm bands so the stride is visible.
describe('walk frames (ACT-1)', () => {
  const walkLeft = BOY_WALK_FRAMES['walk-left'];
  const walkRight = BOY_WALK_FRAMES['walk-right'];

  // Given the walk-left and walk-right grids for phases 0-3,
  // When each walk-right pixel is read at column width-1-x, Then it equals the walk-left pixel at column x.
  it('walk-right is walk-left mirrored per frame', () => {
    for (let n = 0; n < 4; n++) {
      const h = walkLeft[n].length;
      const w = walkLeft[n][0].length;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          expect(walkRight[n][y][w - 1 - x], `frame ${n} row ${y} col ${x}`).toBe(walkLeft[n][y][x]);
        }
      }
    }
  });

  // Given walk-left frame 0 and frame 2 and the leg and arm bands from boyWalk.ts,
  // When each band is compared row by row, Then each band has at least one differing row.
  it('walk-left frame 0 and frame 2 differ in leg and arm rows', () => {
    const f0 = walkLeft[0];
    const f2 = walkLeft[2];
    const bandDiffers = (rows: number[]) => rows.some((y) => JSON.stringify(f0[y]) !== JSON.stringify(f2[y]));
    expect(bandDiffers(BOY_LEG_ROWS), 'leg band differs between frame 0 and frame 2').toBe(true);
    expect(bandDiffers(BOY_ARM_ROWS), 'arm band differs between frame 0 and frame 2').toBe(true);
  });
});

// REQ-SG15-1: the boy sheet lists walk-left, walk-right, idle and interact frames, in that order.
describe('boy sheet source', () => {
  // Given BOY_SHEET_SOURCE and the walk frames, When the sheet frames are read,
  // Then the first two frames are idle, followed by walk-right, walk-left and interact.
  it('lists idle, walk and interact frames in order', () => {
    const frames = BOY_SHEET_SOURCE.frames;
    expect(frames.length).toBe(13);
    expect(frames.slice(0, 2)).toEqual(boyIdleFrames());
    expect(frames.slice(2, 6)).toEqual(BOY_WALK_FRAMES['walk-right']);
    expect(frames.slice(6, 10)).toEqual(BOY_WALK_FRAMES['walk-left']);
    expect(frames.slice(10, 13)).toEqual(boyInteractFrames());
  });
});

describe('generateAssets sheet output', () => {
  // Given the real art sources and PALETTE, When generateAssets runs,
  // Then worlds/the-boys-room/characters/boy-sheet.png is emitted and its bytes start with the PNG signature.
  it('emits worlds/the-boys-room/characters/boy-sheet.png', () => {
    const { files } = generateAssets(ART_SOURCES, PALETTE);
    const sheet = files.find((file) => file.path === 'worlds/the-boys-room/characters/boy-sheet.png');
    expect(sheet, 'worlds/the-boys-room/characters/boy-sheet.png in generated files').toBeDefined();
    const bytes = sheet!.bytes;
    expect([...bytes.slice(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });
});

// REQ-SG15-2: character:boy-sheet exposes walk-left, walk-right, idle and interact clips whose
// frame indices resolve to the sheet, use pairwise distinct grids, and the manifest parses.
describe('character:boy-sheet entry', () => {
  const ANIMATION_KEYS = ['walk-left', 'walk-right', 'idle', 'interact'];
  const { entries } = generateAssets(ART_SOURCES, PALETTE);
  const entry = entries.find((e) => e.id === 'character:boy-sheet');

  // Given the entry generateAssets builds for character:boy-sheet,
  // When its animations are read, Then the keys are walk-left, walk-right, idle, interact
  // and every frame index is below the number of sheet frames.
  it('animation indices resolve to sheet frames', () => {
    expect(entry, 'character:boy-sheet entry from generateAssets').toBeDefined();
    const animations = (entry as any).animations as Record<string, { frames: number[] }>;
    // Clip order is not significant (manifest keys may be emitted in any order); the set of clips is.
    expect(Object.keys(animations).sort()).toEqual([...ANIMATION_KEYS].sort());
    const frameTotal = BOY_SHEET_SOURCE.frames.length;
    for (const key of ANIMATION_KEYS) {
      for (const index of animations[key].frames) {
        expect(index, `${key} index ${index}`).toBeGreaterThanOrEqual(0);
        expect(index, `${key} index ${index}`).toBeLessThan(frameTotal);
      }
    }
  });

  // Given each animation's indices mapped to BOY_SHEET_SOURCE grids,
  // When the grids are serialised, Then each animation has as many distinct grids as frames.
  it('every animation has pairwise distinct grids', () => {
    const animations = (entry as any).animations as Record<string, { frames: number[] }>;
    const frames = BOY_SHEET_SOURCE.frames;
    for (const key of ANIMATION_KEYS) {
      const indices = animations[key].frames;
      const grids = indices.map((i) => frames[i]);
      expect(new Set(grids.map((g) => JSON.stringify(g))).size, `${key} distinct grids`).toBe(indices.length);
    }
  });

  // Given the updated the-boys-room manifest.json imported statically,
  // When parseManifest runs on it, Then it reports no issues.
  it('parseManifest accepts the updated manifest', () => {
    // parseManifest returns { ok: true, data } or { ok: false, errors }; "no issues" means no errors.
    const result = parseManifest(manifest);
    expect(result.ok ? [] : result.errors).toEqual([]);
  });
});

// UNIT-346 / REQ-171: idle frame 1 moves only IDLE_TORSO_HEAD_ROWS up by BREATH; arm and leg rows stay.
describe('character:boy-sheet idle breath (UNIT-346)', () => {
  // Given idle frame 0 and idle frame 1 from boyFrame('idle'), built with the same arguments as the other tests,
  // When each IDLE_TORSO_HEAD_ROWS row r of frame 1 is read,
  // Then it equals frame 0 row r + BREATH (the row shifted up by BREATH), and every other row equals frame 0.
  it('character:boy-sheet idle frame 1 is idle frame 0 shifted up by BREATH', () => {
    const [frame0, frame1] = boyFrame('idle') as Array<Array<number[]>>;
    expect(frame1.length).toBe(frame0.length);
    for (let y = 0; y < frame0.length; y++) {
      if (IDLE_TORSO_HEAD_ROWS.includes(y)) {
        expect(frame1[y], `idle frame 1 row ${y} is frame 0 row ${y + BREATH}`).toEqual(frame0[y + BREATH]);
      } else {
        expect(frame1[y], `idle frame 1 row ${y} equals frame 0 row ${y}`).toEqual(frame0[y]);
      }
    }
  });

  // Given idle frame 0 and idle frame 1 and the arm and leg rows (rows not in IDLE_TORSO_HEAD_ROWS),
  // When those rows are compared,
  // Then every arm and leg row of frame 1 equals the same row of frame 0.
  it('character:boy-sheet idle frame 1 arm and leg rows equal idle frame 0', () => {
    const [frame0, frame1] = boyFrame('idle') as Array<Array<number[]>>;
    const armAndLegRows = Array.from({ length: frame0.length }, (_, y) => y).filter(
      (y) => !IDLE_TORSO_HEAD_ROWS.includes(y),
    );
    expect(armAndLegRows.length).toBeGreaterThan(0);
    for (const y of armAndLegRows) {
      expect(frame1[y], `idle frame 1 row ${y} equals frame 0 row ${y}`).toEqual(frame0[y]);
    }
  });

  // Given the exported BREATH constant,
  // When its value is read, Then it is a number of at least 2 pixels.
  it('idle breath is at least 2 pixels', () => {
    expect(typeof BREATH).toBe('number');
    expect(BREATH).toBeGreaterThanOrEqual(2);
  });

  // Given idle frame 0 and idle frame 1,
  // When each IDLE_TORSO_HEAD_ROWS row is compared,
  // Then at least one of those rows differs between the two frames, so the breath is visible.
  it('idle frame 1 differs from idle frame 0 in at least one IDLE_TORSO_HEAD_ROWS row', () => {
    const [frame0, frame1] = boyFrame('idle') as Array<Array<number[]>>;
    const differing = IDLE_TORSO_HEAD_ROWS.filter(
      (y) => JSON.stringify(frame0[y]) !== JSON.stringify(frame1[y]),
    );
    expect(differing.length, 'IDLE_TORSO_HEAD_ROWS rows that differ').toBeGreaterThanOrEqual(1);
  });
});
