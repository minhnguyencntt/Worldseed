import { describe, it, expect } from 'vitest';
import { BOY_SHEET_SOURCE } from '../src/art/boy';
import { BOY_WALK_FRAMES } from '../src/art/boyWalk';
import { boyIdleFrames } from '../src/art/boyIdle';
import { boyInteractFrames } from '../src/art/boyInteract';
import { ART_SOURCES } from '../src/art/sources';
import { generateAssets } from '../src/lib/generateAssets';
import { PALETTE } from '../src/lib/palette';

// Boy sheet spec (REQ-SG15-1): 13 frames, using only PALETTE indices.
// Frames 0-7 are walk poses (32 rows by 32 columns); frames 8-12 are idle and interact poses (48 rows by 32 columns).
const FRAME_COUNT = 13;
const WALK_FRAME_COUNT = 8;
const WALK_ROWS = 32;
const POSE_ROWS = 48;
const FRAME_COLUMNS = 32;
const expectedRows = (i: number) => (i < WALK_FRAME_COUNT ? WALK_ROWS : POSE_ROWS);

describe('new: boy sheet frames', () => {
  const frames = BOY_SHEET_SOURCE.frames;

  it('has 13 frames', () => {
    expect(frames.length).toBe(FRAME_COUNT);
  });

  it('walk frames are 32 rows and idle and interact frames are 48 rows, all 32 columns', () => {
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

// REQ-SG15-1: the boy sheet lists walk-left, walk-right, idle and interact frames, in that order.
describe('boy sheet source', () => {
  // Given BOY_SHEET_SOURCE and the walk frames, When the sheet frames are read,
  // Then the first four frames are the walk-left grids, followed by walk-right, idle and interact.
  it('lists walk, idle and interact frames in order', () => {
    const frames = BOY_SHEET_SOURCE.frames;
    expect(frames.length).toBe(13);
    expect(frames.slice(0, 4)).toEqual(BOY_WALK_FRAMES['walk-left']);
    expect(frames.slice(4, 8)).toEqual(BOY_WALK_FRAMES['walk-right']);
    expect(frames.slice(8, 10)).toEqual(boyIdleFrames());
    expect(frames.slice(10, 13)).toEqual(boyInteractFrames());
  });
});

describe('generateAssets sheet output', () => {
  // Given the real art sources and PALETTE, When generateAssets runs,
  // Then characters/boy-sheet.png is emitted and its bytes start with the PNG signature.
  it('emits characters/boy-sheet.png', () => {
    const { files } = generateAssets(ART_SOURCES, PALETTE);
    const sheet = files.find((file) => file.path === 'characters/boy-sheet.png');
    expect(sheet, 'characters/boy-sheet.png in generated files').toBeDefined();
    const bytes = sheet!.bytes;
    expect([...bytes.slice(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });
});
