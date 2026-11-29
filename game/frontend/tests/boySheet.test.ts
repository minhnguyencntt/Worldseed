import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng } from '../src/lib/pngDecode';

const SHEET_PATH = resolve(
  process.cwd(),
  '..',
  'public/assets/worlds/the-boys-room/characters/boy-sheet.png',
);

const FRAME_WIDTH = 32;
const FRAME_HEIGHT = 48;
const FRAME_COUNT = 13;
const IDLE_FRAME = 0;
const INTERACT_FRAMES = [10, 11, 12];
const HEAD_SCAN_ROWS = 12;
// Cap band: the first rows of the head, counted from the topmost opaque row.
const CAP_ROWS = 4;
const MAX_DELTA_PX = 1;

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

// Leftmost and rightmost opaque column in row y, or null when the row is empty.
function opaqueColumnSpan(
  frame: SheetFrame,
  y: number,
): { left: number; right: number } | null {
  let left = -1;
  let right = -1;
  for (let x = 0; x < frame.width; x++) {
    if (frame.data[(y * frame.width + x) * 4 + 3] === 255) {
      if (left < 0) left = x;
      right = x;
    }
  }
  return left < 0 ? null : { left, right };
}

function topOpaqueRow(frame: SheetFrame): number {
  for (let y = 0; y < frame.height; y++) {
    if (opaqueWidth(frame, y) > 0) return y;
  }
  throw new Error('frame has no opaque pixels');
}

// Head height: topmost opaque row to the chin. The chin is the first row below
// the widest head row (within the top HEAD_SCAN_ROWS) where the opaque width
// drops below half of the head width.
function headHeight(frame: SheetFrame): number {
  const top = topOpaqueRow(frame);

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

describe('interact frames match idle', () => {
  it('head height within 1 px of idle', () => {
    expect(sheet.width).toBe(FRAME_WIDTH * FRAME_COUNT);
    expect(sheet.height).toBe(FRAME_HEIGHT);

    const idleHeight = headHeight(sliceFrame(IDLE_FRAME));
    for (const index of INTERACT_FRAMES) {
      const interactHeight = headHeight(sliceFrame(index));
      expect(
        Math.abs(interactHeight - idleHeight),
        `frame ${index} head height ${interactHeight} vs idle ${idleHeight}`,
      ).toBeLessThanOrEqual(MAX_DELTA_PX);
    }
  });

  it('cap rows match idle footprint', () => {
    const idle = sliceFrame(IDLE_FRAME);
    const idleTop = topOpaqueRow(idle);

    for (const index of INTERACT_FRAMES) {
      const frame = sliceFrame(index);
      const top = topOpaqueRow(frame);
      for (let row = 0; row < CAP_ROWS; row++) {
        const idleSpan = opaqueColumnSpan(idle, idleTop + row);
        const span = opaqueColumnSpan(frame, top + row);
        expect(
          span !== null && idleSpan !== null,
          `frame ${index} cap row ${row} has no opaque pixels`,
        ).toBe(true);
        if (!span || !idleSpan) continue;
        expect(
          Math.abs(span.left - idleSpan.left),
          `frame ${index} cap row ${row} left column ${span.left} vs idle ${idleSpan.left}`,
        ).toBeLessThanOrEqual(MAX_DELTA_PX);
        expect(
          Math.abs(span.right - idleSpan.right),
          `frame ${index} cap row ${row} right column ${span.right} vs idle ${idleSpan.right}`,
        ).toBeLessThanOrEqual(MAX_DELTA_PX);
      }
    }
  });
});
