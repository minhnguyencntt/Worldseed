import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng } from '../src/lib/pngDecode';

const REPO_ROOT = resolve(process.cwd(), '..', '..');
const SHEET_PATH = resolve(
  process.cwd(),
  '..',
  'public/assets/worlds/the-boys-room/characters/boy-sheet.png',
);
const JOBS_PATH = resolve(process.cwd(), 'scripts/boy-fit-jobs.json');

const FRAME_WIDTH = 32;
const FRAME_HEIGHT = 48;
const HEAD_SCAN_ROWS = 12;

interface SheetFrame {
  width: number;
  height: number;
  data: Uint8Array;
}

const sheet = decodePng(new Uint8Array(readFileSync(SHEET_PATH)));

function sliceFrame(index: number): SheetFrame {
  const data = new Uint8Array(FRAME_WIDTH * FRAME_HEIGHT * 4);
  for (let y = 0; y < FRAME_HEIGHT; y++) {
    const srcRow = (y * sheet.width + index * FRAME_WIDTH) * 4;
    data.set(
      sheet.data.subarray(srcRow, srcRow + FRAME_WIDTH * 4),
      y * FRAME_WIDTH * 4,
    );
  }
  return { width: FRAME_WIDTH, height: FRAME_HEIGHT, data };
}

// Number of fully opaque (alpha 255) pixels in row y.
function opaqueWidth(frame: SheetFrame, y: number): number {
  let count = 0;
  for (let x = 0; x < frame.width; x++) {
    if (frame.data[(y * frame.width + x) * 4 + 3] === 255) count++;
  }
  return count;
}

// Head height: topmost opaque row to the chin. The head width is the widest
// opaque row in the top rows; the chin is the first row below that widest
// row where the opaque width drops below half the head width.
function headHeight(frame: SheetFrame): number {
  let top = -1;
  for (let y = 0; y < frame.height && top < 0; y++) {
    if (opaqueWidth(frame, y) > 0) top = y;
  }
  if (top < 0) throw new Error('frame has no opaque pixels');

  let headWidth = 0;
  let widestRow = top;
  for (let y = top; y < Math.min(frame.height, top + HEAD_SCAN_ROWS); y++) {
    const w = opaqueWidth(frame, y);
    if (w > headWidth) {
      headWidth = w;
      widestRow = y;
    }
  }

  for (let y = widestRow + 1; y < frame.height; y++) {
    if (opaqueWidth(frame, y) < headWidth / 2) return y - top;
  }
  throw new Error('chin not found');
}

describe('boy-sheet interact frames', () => {
  it('interact head height matches idle', () => {
    const idleHeights = [0, 1].map((f) => headHeight(sliceFrame(f)));
    const interactHeights = [10, 11, 12].map((f) => headHeight(sliceFrame(f)));

    for (const h of interactHeights) {
      for (const idle of idleHeights) {
        expect(Math.abs(h - idle)).toBeLessThanOrEqual(1);
      }
    }
  });

  it('fit job lists interact sources', () => {
    const jobs = JSON.parse(readFileSync(JOBS_PATH, 'utf8')) as Array<{
      id: string;
      animations?: { interact?: unknown };
    }>;
    const sheetJob = jobs.find((job) => job.id === 'character:boy-sheet');
    expect(sheetJob).toBeDefined();

    const interact = sheetJob?.animations?.interact as
      | Array<{ frame: number; inputPath: string }>
      | undefined;
    expect(Array.isArray(interact)).toBe(true);
    expect(interact).toHaveLength(3);

    for (const source of interact ?? []) {
      expect(existsSync(resolve(REPO_ROOT, source.inputPath))).toBe(true);
    }
  });
});
