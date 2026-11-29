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
const WALK_RIGHT_FRAMES = [2, 3, 4, 5];
const WALK_LEFT_FRAMES = [6, 7, 8, 9];
const LOGO_MIN_PX = 2;
const LOGO_COLORS = {
  indigo: [0x4f, 0x46, 0xe5],
  violet: [0x7c, 0x5c, 0xf6],
  orange: [0xf0, 0x81, 0x4a],
} as const;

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

// Number of opaque pixels in the cap rows of the frame whose RGB equals color.
function colorCountInCap(
  frame: SheetFrame,
  color: readonly [number, number, number],
): number {
  const top = topOpaqueRow(frame);
  let count = 0;
  for (let y = top; y < top + CAP_ROWS; y++) {
    for (let x = 0; x < frame.width; x++) {
      const i = (y * frame.width + x) * 4;
      if (
        frame.data[i + 3] === 255 &&
        frame.data[i] === color[0] &&
        frame.data[i + 1] === color[1] &&
        frame.data[i + 2] === color[2]
      ) {
        count++;
      }
    }
  }
  return count;
}

// Horizontal mirror of a frame (column x becomes column width - 1 - x).
function mirrorFrame(frame: SheetFrame): SheetFrame {
  const data = new Uint8Array(frame.data.length);
  for (let y = 0; y < frame.height; y++) {
    for (let x = 0; x < frame.width; x++) {
      const src = (y * frame.width + x) * 4;
      const dst = (y * frame.width + (frame.width - 1 - x)) * 4;
      data.set(frame.data.subarray(src, src + 4), dst);
    }
  }
  return { width: frame.width, height: frame.height, data };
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

  it('cap rows contain indigo, violet and orange in every frame', () => {
    for (let index = 0; index < FRAME_COUNT; index++) {
      const frame = sliceFrame(index);
      for (const [name, color] of Object.entries(LOGO_COLORS)) {
        const count = colorCountInCap(frame, color);
        expect(
          count,
          `frame ${index} ${name} cap pixels ${count}, need at least ${LOGO_MIN_PX}`,
        ).toBeGreaterThanOrEqual(LOGO_MIN_PX);
      }
    }

    WALK_LEFT_FRAMES.forEach((leftIndex, i) => {
      const rightIndex = WALK_RIGHT_FRAMES[i];
      const mirrored = mirrorFrame(sliceFrame(rightIndex));
      const left = sliceFrame(leftIndex);
      expect(
        left.data.every((value, k) => value === mirrored.data[k]),
        `walk-left frame ${leftIndex} is not the mirror of walk-right frame ${rightIndex}`,
      ).toBe(true);
    });
  });
});
