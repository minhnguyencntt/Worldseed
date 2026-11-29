import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cleanStrayPixels, type RgbaImage } from '../scripts/fitSprites';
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

// Synthetic 5x5 RGBA buffer; pixels not returned by pixelAt are fully transparent.
const SYNTH_SIZE = 5;
function syntheticImage(
  pixelAt: (x: number, y: number) => [number, number, number, number] | null,
): RgbaImage {
  const data = new Uint8Array(SYNTH_SIZE * SYNTH_SIZE * 4);
  for (let y = 0; y < SYNTH_SIZE; y++) {
    for (let x = 0; x < SYNTH_SIZE; x++) {
      const px = pixelAt(x, y);
      if (px) data.set(px, (y * SYNTH_SIZE + x) * 4);
    }
  }
  return { width: SYNTH_SIZE, height: SYNTH_SIZE, data };
}

function synthPixel(img: RgbaImage, x: number, y: number): number[] {
  const i = (y * img.width + x) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
}

// Pale definition shared with fitSprites.ts cleanStrayPixels: luminance 0.299*r+0.587*g+0.114*b >= 200.
function isPaleRgb(r: number, g: number, b: number): boolean {
  return 0.299 * r + 0.587 * g + 0.114 * b >= 200;
}

const LIGHT_PX: [number, number, number, number] = [255, 255, 255, 255];
const DARK_PX: [number, number, number, number] = [20, 20, 20, 255];

describe('cleanStrayPixels', () => {
  it('removes a light pixel that has a transparent neighbour even when it has 5 opaque neighbours', () => {
    // Light centre (2,2); 5 opaque dark neighbours (top row and left/right), 3 transparent below.
    const input = syntheticImage((x, y) => {
      if (x === 2 && y === 2) return LIGHT_PX;
      if (y === 1 && x >= 1 && x <= 3) return DARK_PX;
      if (y === 2 && (x === 1 || x === 3)) return DARK_PX;
      return null;
    });

    const out = cleanStrayPixels(input);

    expect(synthPixel(out, 2, 2), 'light pixel with a transparent neighbour is removed').toEqual([0, 0, 0, 0]);
    expect(synthPixel(out, 2, 1), 'dark neighbour (2,1) is kept').toEqual([...DARK_PX]);
  });

  it('keeps a light pixel surrounded by 8 opaque dark pixels', () => {
    // Light centre (2,2) inside a full 3x3 block of opaque dark pixels: no transparent neighbour.
    const input = syntheticImage((x, y) => {
      if (x === 2 && y === 2) return LIGHT_PX;
      if (x >= 1 && x <= 3 && y >= 1 && y <= 3) return DARK_PX;
      return null;
    });

    const out = cleanStrayPixels(input);

    expect(synthPixel(out, 2, 2), 'light pixel with 8 opaque neighbours is kept').toEqual([...LIGHT_PX]);
  });

  it('keeps a dark pixel that sits next to transparency', () => {
    const input = syntheticImage((x, y) => (x === 2 && y === 2 ? [10, 10, 10, 255] : null));

    const out = cleanStrayPixels(input);

    expect(synthPixel(out, 2, 2), 'dark pixel next to transparency is kept').toEqual([10, 10, 10, 255]);
  });
});

describe('boy sheet light pixels', () => {
  it('no light pixel on the outline in any frame', () => {
    const violations: string[] = [];
    for (let index = 0; index < FRAME_COUNT; index++) {
      const frame = sliceFrame(index);
      for (let y = 0; y < frame.height; y++) {
        for (let x = 0; x < frame.width; x++) {
          const i = (y * frame.width + x) * 4;
          const alpha = frame.data[i + 3];
          if (alpha !== 0 && alpha !== 255) {
            violations.push(`frame ${index} (${x},${y}) alpha ${alpha} is partial`);
            continue;
          }
          if (alpha !== 255) continue;
          const isLight = isPaleRgb(frame.data[i], frame.data[i + 1], frame.data[i + 2]);
          if (!isLight) continue;
          let transparentNeighbour = false;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nx = x + dx;
              const ny = y + dy;
              if (nx < 0 || ny < 0 || nx >= frame.width || ny >= frame.height) continue;
              if (frame.data[(ny * frame.width + nx) * 4 + 3] === 0) transparentNeighbour = true;
            }
          }
          if (transparentNeighbour) {
            violations.push(`frame ${index} (${x},${y}) light pixel next to transparency`);
          }
        }
      }
    }
    expect(violations, 'partial alpha or outline light pixels in sheet frames').toEqual([]);
  });
});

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

const PORTRAIT_JOB_ID = 'character:boy-portrait';
const PORTRAIT_SIZE = 32;

// Portrait file path, read from the portrait job in boy-fit-jobs.json.
function portraitPath(): string {
  const jobs = JSON.parse(
    readFileSync(resolve(process.cwd(), 'scripts', 'boy-fit-jobs.json'), 'utf8'),
  ) as Array<{ id: string; outputPath: string }>;
  const job = jobs.find((entry) => entry.id === PORTRAIT_JOB_ID);
  if (!job) throw new Error(`no ${PORTRAIT_JOB_ID} job in boy-fit-jobs.json`);
  return resolve(process.cwd(), '..', 'public/assets', job.outputPath);
}

describe('portrait matches idle', () => {
  it('portrait matches idle palette and logo', () => {
    const decoded = decodePng(new Uint8Array(readFileSync(portraitPath())));
    expect(decoded.width).toBe(PORTRAIT_SIZE);
    expect(decoded.height).toBe(PORTRAIT_SIZE);
    const portrait: SheetFrame = {
      width: decoded.width,
      height: decoded.height,
      data: decoded.data,
    };

    // Palette: every opaque colour used by the idle frame (frame 0 of the sheet).
    const idle = sliceFrame(IDLE_FRAME);
    const palette = new Set<string>();
    for (let i = 0; i < idle.data.length; i += 4) {
      if (idle.data[i + 3] === 255) {
        palette.add(`${idle.data[i]},${idle.data[i + 1]},${idle.data[i + 2]}`);
      }
    }

    const offPalette: string[] = [];
    const badAlpha: string[] = [];
    const outline: string[] = [];
    for (let y = 0; y < portrait.height; y++) {
      for (let x = 0; x < portrait.width; x++) {
        const i = (y * portrait.width + x) * 4;
        const a = portrait.data[i + 3];
        if (a !== 0 && a !== 255) {
          badAlpha.push(`(${x},${y}) alpha ${a}`);
          continue;
        }
        if (a !== 255) continue;
        const r = portrait.data[i];
        const g = portrait.data[i + 1];
        const b = portrait.data[i + 2];
        if (!palette.has(`${r},${g},${b}`)) {
          offPalette.push(`(${x},${y}) rgb ${r},${g},${b}`);
        }
        if (!isPaleRgb(r, g, b)) continue;
        let transparentNeighbour = false;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= portrait.width || ny >= portrait.height) continue;
            if (portrait.data[(ny * portrait.width + nx) * 4 + 3] === 0) transparentNeighbour = true;
          }
        }
        if (transparentNeighbour) outline.push(`(${x},${y}) rgb ${r},${g},${b}`);
      }
    }
    expect(offPalette, 'opaque portrait colours not in the idle palette').toEqual([]);
    expect(badAlpha, 'portrait pixels with alpha other than 0 or 255').toEqual([]);
    expect(outline, 'light portrait pixels with a fully transparent 8-neighbour').toEqual([]);

    for (const [name, color] of Object.entries(LOGO_COLORS)) {
      const count = colorCountInCap(portrait, color);
      expect(
        count,
        `portrait ${name} cap pixels ${count}, need at least ${LOGO_MIN_PX}`,
      ).toBeGreaterThanOrEqual(LOGO_MIN_PX);
    }
  });
});

// Pale opaque pixels (luminance >= 200) with a fully transparent 4-neighbour, as "x,y" strings.
function paleTouchingTransparent(data: Uint8Array, width: number, height: number): string[] {
  const hits: string[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] !== 255) continue;
      if (!isPaleRgb(data[i], data[i + 1], data[i + 2])) continue;
      const neighbours = [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ];
      for (const [nx, ny] of neighbours) {
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        if (data[(ny * width + nx) * 4 + 3] === 0) {
          hits.push(`(${x},${y})`);
          break;
        }
      }
    }
  }
  return hits;
}

describe('boy sheet pale pixels', () => {
  it('no pale pixel touches transparent space in any of the 13 frames, and every alpha is 0 or 255', () => {
    for (let index = 0; index < FRAME_COUNT; index++) {
      const frame = sliceFrame(index);
      const badAlpha: string[] = [];
      for (let i = 3; i < frame.data.length; i += 4) {
        const a = frame.data[i];
        if (a !== 0 && a !== 255) badAlpha.push(`pixel ${(i - 3) / 4} alpha ${a}`);
      }
      expect(badAlpha, `frame ${index} alpha values other than 0 or 255`).toEqual([]);
      expect(
        paleTouchingTransparent(frame.data, frame.width, frame.height),
        `frame ${index} pale pixels touching transparent space`,
      ).toEqual([]);
    }
  });

  it('no pale pixel touches transparent space in the portrait, and every alpha is 0 or 255', () => {
    const decoded = decodePng(new Uint8Array(readFileSync(portraitPath())));
    const badAlpha: string[] = [];
    for (let i = 3; i < decoded.data.length; i += 4) {
      const a = decoded.data[i];
      if (a !== 0 && a !== 255) badAlpha.push(`pixel ${(i - 3) / 4} alpha ${a}`);
    }
    expect(badAlpha, 'portrait alpha values other than 0 or 255').toEqual([]);
    expect(
      paleTouchingTransparent(decoded.data, decoded.width, decoded.height),
      'portrait pale pixels touching transparent space',
    ).toEqual([]);
  });
});

const LOGO_ROWS = 14;
const LOGO_TOLERANCE = 60;
const LOGO_INDIGO_RANGE: [number, number] = [7, 30];
const LOGO_VIOLET_RANGE: [number, number] = [16, 20];
const LOGO_FOOTPRINT_FRAMES = [4, 8];

// Opaque pixels in rows y < maxRow whose RGB is within tolerance (max channel delta) of color.
function countNearColorInRows(
  frame: SheetFrame,
  color: readonly [number, number, number],
  maxRow: number,
  tolerance: number,
): number {
  let count = 0;
  for (let y = 0; y < maxRow && y < frame.height; y++) {
    for (let x = 0; x < frame.width; x++) {
      const i = (y * frame.width + x) * 4;
      if (frame.data[i + 3] !== 255) continue;
      const delta = Math.max(
        Math.abs(frame.data[i] - color[0]),
        Math.abs(frame.data[i + 1] - color[1]),
        Math.abs(frame.data[i + 2] - color[2]),
      );
      if (delta <= tolerance) count++;
    }
  }
  return count;
}

describe('boy sheet logo footprint', () => {
  it('logo footprint consistent in frames 5 and 9: indigo, violet and orange in cap rows, indigo count in range of other frames', () => {
    const indigoByFrame: number[] = [];
    for (let index = 0; index < FRAME_COUNT; index++) {
      const frame = sliceFrame(index);
      const indigo = countNearColorInRows(frame, LOGO_COLORS.indigo, LOGO_ROWS, LOGO_TOLERANCE);
      const violet = countNearColorInRows(frame, LOGO_COLORS.violet, LOGO_ROWS, LOGO_TOLERANCE);
      const orange = countNearColorInRows(frame, LOGO_COLORS.orange, LOGO_ROWS, LOGO_TOLERANCE);
      indigoByFrame[index] = indigo;
      if (LOGO_FOOTPRINT_FRAMES.includes(index)) {
        expect(
          indigo >= LOGO_INDIGO_RANGE[0] && indigo <= LOGO_INDIGO_RANGE[1],
          `frame ${index} indigo cap pixels ${indigo}, need ${LOGO_INDIGO_RANGE[0]} to ${LOGO_INDIGO_RANGE[1]}`,
        ).toBe(true);
        expect(
          violet >= LOGO_VIOLET_RANGE[0] && violet <= LOGO_VIOLET_RANGE[1],
          `frame ${index} violet cap pixels ${violet}, need ${LOGO_VIOLET_RANGE[0]} to ${LOGO_VIOLET_RANGE[1]}`,
        ).toBe(true);
      }
      expect(
        orange,
        `frame ${index} orange cap pixels ${orange}, need at least ${LOGO_MIN_PX}`,
      ).toBeGreaterThanOrEqual(LOGO_MIN_PX);
    }

    const others = indigoByFrame
      .filter((_, index) => !LOGO_FOOTPRINT_FRAMES.includes(index))
      .sort((a, b) => a - b);
    const median = others[Math.floor(others.length / 2)];
    for (const index of LOGO_FOOTPRINT_FRAMES) {
      expect(
        Math.abs(indigoByFrame[index] - median),
        `frame ${index} indigo cap pixels ${indigoByFrame[index]} vs median of other frames ${median}`,
      ).toBeLessThanOrEqual(3);
    }
  });
});

describe('boy sheet walk mirror', () => {
  it('walk-left mirrors walk-right: each walk-left frame is the exact horizontal pixel mirror of its walk-right frame', () => {
    WALK_LEFT_FRAMES.forEach((leftIndex, i) => {
      const rightIndex = WALK_RIGHT_FRAMES[i];
      const mirrored = mirrorFrame(sliceFrame(rightIndex));
      const left = sliceFrame(leftIndex);
      const firstDiff = left.data.findIndex((value, k) => value !== mirrored.data[k]);
      expect(
        firstDiff,
        `walk-left frame ${leftIndex} differs from the mirror of walk-right frame ${rightIndex} at byte ${firstDiff}`,
      ).toBe(-1);
    });
  });
});
