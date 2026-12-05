import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

// The start-screen boy sheet: four 48x88 frames side by side.
const artDir = __dirname;
const sheet = JSON.parse(readFileSync(join(artDir, 'start-boy.json'), 'utf8')) as {
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
};

type Rgba = { width: number; height: number; data: Uint8Array };

// Decodes an 8-bit RGBA, non-interlaced PNG (the format of start-boy.png).
function decodePng(file: Buffer): Rgba {
  let pos = 8;
  let width = 0;
  let height = 0;
  const idat: Buffer[] = [];
  while (pos < file.length) {
    const len = file.readUInt32BE(pos);
    const type = file.toString('ascii', pos + 4, pos + 8);
    const body = file.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      if (body[8] !== 8 || body[9] !== 6 || body[12] !== 0) throw new Error('expected 8-bit non-interlaced RGBA PNG');
    } else if (type === 'IDAT') {
      idat.push(body);
    }
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = 4;
  const stride = width * bpp;
  const data = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const r = raw[src + x];
      const a = x >= bpp ? data[y * stride + x - bpp] : 0;
      const b = y > 0 ? data[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y > 0 ? data[(y - 1) * stride + x - bpp] : 0;
      let v: number;
      if (filter === 0) v = r;
      else if (filter === 1) v = r + a;
      else if (filter === 2) v = r + b;
      else if (filter === 3) v = r + ((a + b) >> 1);
      else {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v = r + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      }
      data[y * stride + x] = v & 255;
    }
  }
  return { width, height, data };
}

const OPAQUE = 128; // alpha at or above this counts as solid
const HEAD_ROWS = 28; // rows above this line are the head band, the rest the body band

// Measured on the clean sprite. Each threshold leaves room for the
// sprite's real gaps and rejects a copy with any new hole, see-through
// pixel or speckle.
const CLEAN_HOLE_PIXELS = 590; // enclosed transparent pixels (beside the staff, between the legs)
const MIN_HEAD_OPAQUE = 2306; // 97% of the clean head band (2378)
const MIN_BODY_OPAQUE = 6786; // 97% of the clean body band (6996)
const MAX_PARTIAL_ALPHA = 0; // no semi-transparent pixels
const MAX_CLUSTERS = sheet.frameCount; // one solid figure per frame, no detached speckles

type Metrics = {
  holes: number;
  headOpaque: number;
  bodyOpaque: number;
  partial: number;
  clusters: number;
};

function measure(img: Rgba): Metrics {
  const { width: w, height: h, data } = img;
  const alpha = (x: number, y: number) => data[(y * w + x) * 4 + 3];

  let headOpaque = 0;
  let bodyOpaque = 0;
  let partial = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = alpha(x, y);
      if (a > 0 && a < 255) partial++;
      if (a === 255) {
        if (y < HEAD_ROWS) headOpaque++;
        else bodyOpaque++;
      }
    }
  }

  // Transparent pixels not reachable from the image border are holes.
  const outside = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = y * w + x;
    if (outside[i] || alpha(x, y) >= OPAQUE) return;
    outside[i] = 1;
    stack.push(i);
  };
  for (let x = 0; x < w; x++) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    push(0, y);
    push(w - 1, y);
  }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w;
    const y = (i - x) / w;
    push(x + 1, y);
    push(x - 1, y);
    push(x, y + 1);
    push(x, y - 1);
  }
  let holes = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!outside[y * w + x] && alpha(x, y) < OPAQUE) holes++;
    }
  }

  // Count solid clusters (4-connected) of opaque pixels.
  const seen = new Uint8Array(w * h);
  let clusters = 0;
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || alpha(start % w, Math.floor(start / w)) < OPAQUE) continue;
    clusters++;
    const todo = [start];
    seen[start] = 1;
    while (todo.length) {
      const i = todo.pop()!;
      const x = i % w;
      const y = (i - x) / w;
      for (const [nx, ny] of [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ]) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (seen[j] || alpha(nx, ny) < OPAQUE) continue;
        seen[j] = 1;
        todo.push(j);
      }
    }
  }

  return { holes, headOpaque, bodyOpaque, partial, clusters };
}

function failures(m: Metrics): string[] {
  const out: string[] = [];
  if (m.holes > CLEAN_HOLE_PIXELS) out.push(`holes: ${m.holes} enclosed transparent pixels, max ${CLEAN_HOLE_PIXELS}`);
  if (m.headOpaque < MIN_HEAD_OPAQUE) out.push(`head coverage: ${m.headOpaque} opaque pixels, min ${MIN_HEAD_OPAQUE}`);
  if (m.bodyOpaque < MIN_BODY_OPAQUE) out.push(`body coverage: ${m.bodyOpaque} opaque pixels, min ${MIN_BODY_OPAQUE}`);
  if (m.partial > MAX_PARTIAL_ALPHA) out.push(`partial alpha: ${m.partial} pixels, max ${MAX_PARTIAL_ALPHA}`);
  if (m.clusters > MAX_CLUSTERS) out.push(`detached clusters: ${m.clusters}, max ${MAX_CLUSTERS}`);
  return out;
}

const clean = decodePng(readFileSync(join(artDir, 'start-boy.png')));

// Returns an in-memory copy of the clean sprite with pixels changed by `edit`.
function copyWith(edit: (set: (x: number, y: number, a: number) => void) => void): Rgba {
  const data = new Uint8Array(clean.data);
  const set = (x: number, y: number, a: number) => {
    data[(y * clean.width + x) * 4 + 3] = a;
  };
  edit(set);
  return { width: clean.width, height: clean.height, data };
}

describe('start-screen boy sprite stays solid', () => {
  it('reads the sheet as the four frames it declares', () => {
    expect(clean.width).toBe(sheet.frameWidth * sheet.frameCount);
    expect(clean.height).toBe(sheet.frameHeight);
  });

  it('passes for the clean sprite', () => {
    expect(failures(measure(clean))).toEqual([]);
  });

  it('fails for a hole in the face', () => {
    // A 3x3 hole inside the head of the first frame.
    const img = copyWith((set) => {
      for (let y = 9; y <= 11; y++) for (let x = 22; x <= 24; x++) set(x, y, 0);
    });
    expect(failures(measure(img)).length).toBeGreaterThan(0);
  });

  it('fails for a hole in the body', () => {
    // A 3x3 hole inside the body of the first frame.
    const img = copyWith((set) => {
      for (let y = 44; y <= 46; y++) for (let x = 10; x <= 12; x++) set(x, y, 0);
    });
    expect(failures(measure(img)).length).toBeGreaterThan(0);
  });

  it('fails for see-through pixels', () => {
    // Half-transparent pixels inside the body of the second frame.
    const img = copyWith((set) => {
      for (let x = 60; x <= 64; x++) set(x, 45, 128);
    });
    expect(failures(measure(img)).length).toBeGreaterThan(0);
  });

  it('fails for added speckles', () => {
    // A lone opaque pixel in the empty corner, far from the figure.
    const img = copyWith((set) => set(1, 1, 255));
    expect(failures(measure(img)).length).toBeGreaterThan(0);
  });
});
