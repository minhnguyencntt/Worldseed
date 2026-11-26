import { describe, it, expect } from 'vitest';
import { BOY_SHEET_SOURCE } from '../src/art/boy';
import { BOY_WALK_FRAMES } from '../src/art/boyWalk';
import { boyIdleFrames } from '../src/art/boyIdle';
import { boyInteractFrames } from '../src/art/boyInteract';
import { ART_SOURCES } from '../src/art/sources';
import { generateAssets } from '../src/lib/generateAssets';
import { PALETTE } from '../src/lib/palette';
import { parseManifest } from '@game/assets/manifest';
import manifest from '../../public/assets/worlds/the-boys-room/manifest.json';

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
    expect(Object.keys(animations)).toEqual(ANIMATION_KEYS);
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
