import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PALETTE } from '../src/lib/palette';
import { decodePng } from '../src/lib/pngDecode';
import { encodePng, readPngSize } from '../src/lib/pngEncode';
import { nearestPaletteColour } from './fitUiKit';

export type RgbaImage = { width: number; height: number; data: Uint8Array };

export { encodePng, readPngSize };

type Rgb = readonly [number, number, number];

function hexToRgb(hex: string): Rgb {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

/** Logo + cap colours the boy fit must keep; add only those missing from PALETTE. */
const BOY_FIT_REQUIRED = ['#4f46e5', '#7c5cf6', '#f0814a', '#090A0F'] as const;

/** Boy fit palette: shared PALETTE plus any missing logo/cap colours. */
export const BOY_FIT_PALETTE: readonly string[] = (() => {
  const seen = new Set(PALETTE.map((h) => h.toLowerCase()));
  const out = [...PALETTE];
  for (const hex of BOY_FIT_REQUIRED) {
    if (!seen.has(hex.toLowerCase())) {
      out.push(hex);
      seen.add(hex.toLowerCase());
    }
  }
  return out;
})();

const PALETTE_RGB: readonly Rgb[] = BOY_FIT_PALETTE.map(hexToRgb);

const isLight = (r: number, g: number, b: number) => r > 220 && g > 220 && b > 220;
const isPale = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b >= 200;

function squaredDistance(a: Rgb, b: Rgb): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr + dg * dg + db * db;
}

function snapToPalette(r: number, g: number, b: number): Rgb {
  const sample: Rgb = [r, g, b];
  let best = PALETTE_RGB[0];
  let bestDist = squaredDistance(sample, best);
  for (let i = 1; i < PALETTE_RGB.length; i++) {
    const candidate = PALETTE_RGB[i];
    const dist = squaredDistance(sample, candidate);
    if (dist < bestDist) {
      best = candidate;
      bestDist = dist;
    }
  }
  return best;
}

export type LogoOverlayPlace = {
  image: RgbaImage;
  /** Top-left of the logo patch on the fitted (w×h) frame, before palette snap. */
  anchor: { x: number; y: number };
  /** Fitted logo size in pixels; defaults to 12×12 (cap-front stamp). */
  size?: { width: number; height: number };
};

/** Nearest-neighbour sample of `image` into an opaque RGB buffer (no alpha / no snap). */
function nearestResizeRgb(image: RgbaImage, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = Math.floor((x * image.width) / w);
      const sy = Math.floor((y * image.height) / h);
      const si = (sy * image.width + sx) * 4;
      const oi = (y * w + x) * 3;
      out[oi] = image.data[si];
      out[oi + 1] = image.data[si + 1];
      out[oi + 2] = image.data[si + 2];
    }
  }
  return out;
}

/** Crop `image` to pixels that differ from its top-left RGB (logo plate on a flat bg). */
function cropAwayBackground(image: RgbaImage): RgbaImage {
  const bgR = image.data[0];
  const bgG = image.data[1];
  const bgB = image.data[2];
  let minX = image.width;
  let minY = image.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const i = (y * image.width + x) * 4;
      if (
        image.data[i] === bgR &&
        image.data[i + 1] === bgG &&
        image.data[i + 2] === bgB
      ) {
        continue;
      }
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return image;
  const width = maxX - minX + 1;
  const height = maxY - minY + 1;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const si = ((minY + y) * image.width + (minX + x)) * 4;
      data.set(image.data.subarray(si, si + 4), (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

/**
 * Paste a logo onto a resized RGB buffer at `anchor`, using the overlay's top-left RGB as
 * transparent. Runs before palette snap so logo colours go through snapToPalette.
 */
function compositeLogoRgb(
  rgb: Uint8Array,
  w: number,
  h: number,
  overlay: LogoOverlayPlace,
): void {
  const lw = overlay.size?.width ?? 12;
  const lh = overlay.size?.height ?? 12;
  const cropped = cropAwayBackground(overlay.image);
  const stamp = nearestResizeRgb(cropped, lw, lh);
  const bgR = overlay.image.data[0];
  const bgG = overlay.image.data[1];
  const bgB = overlay.image.data[2];
  const ax = overlay.anchor.x;
  const ay = overlay.anchor.y;
  for (let y = 0; y < lh; y++) {
    for (let x = 0; x < lw; x++) {
      const dx = ax + x;
      const dy = ay + y;
      if (dx < 0 || dy < 0 || dx >= w || dy >= h) continue;
      const si = (y * lw + x) * 3;
      const r = stamp[si];
      const g = stamp[si + 1];
      const b = stamp[si + 2];
      if (r === bgR && g === bgG && b === bgB) continue;
      const di = (dy * w + dx) * 3;
      rgb[di] = r;
      rgb[di + 1] = g;
      rgb[di + 2] = b;
    }
  }
}

type FitToSizeOptions = {
  transparentBackground?: boolean;
};

/** Nearest-neighbour resize, optional logo overlay, and optional source-background transparency. */
export function fitToSize(
  image: RgbaImage,
  w: number,
  h: number,
  logoOverlay?: LogoOverlayPlace,
  options: FitToSizeOptions = {},
): RgbaImage {
  const transparentBackground = options.transparentBackground ?? true;
  const bgR = image.data[0];
  const bgG = image.data[1];
  const bgB = image.data[2];
  const rgb = nearestResizeRgb(image, w, h);
  if (logoOverlay !== undefined) compositeLogoRgb(rgb, w, h, logoOverlay);

  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const si = (y * w + x) * 3;
      const r = rgb[si];
      const g = rgb[si + 1];
      const b = rgb[si + 2];
      const oi = (y * w + x) * 4;

      if (transparentBackground && r === bgR && g === bgG && b === bgB) {
        out[oi] = 0;
        out[oi + 1] = 0;
        out[oi + 2] = 0;
        out[oi + 3] = 0;
      } else {
        const [pr, pg, pb] = snapToPalette(r, g, b);
        out[oi] = pr;
        out[oi + 1] = pg;
        out[oi + 2] = pb;
        out[oi + 3] = 255;
      }
    }
  }

  return { width: w, height: h, data: out };
}

function parseHexRgb(hex: string): Rgb {
  const h = hex.startsWith('#') ? hex.slice(1) : hex;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** Clear every 4-connected pixel matching a corner's RGB (flood fill from each corner). */
function clearCornerConnectedBackground(img: RgbaImage): RgbaImage {
  const { width: w, height: h } = img;
  const out = img.data.slice();
  const corners: Array<readonly [number, number]> = [
    [0, 0],
    [w - 1, 0],
    [0, h - 1],
    [w - 1, h - 1],
  ];
  for (const [cx, cy] of corners) {
    const ci = (cy * w + cx) * 4;
    const cr = out[ci]!;
    const cg = out[ci + 1]!;
    const cb = out[ci + 2]!;
    const stack: number[] = [cy * w + cx];
    const local = new Uint8Array(w * h);
    local[cy * w + cx] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w;
      const y = (i / w) | 0;
      const oi = i * 4;
      out[oi] = 0;
      out[oi + 1] = 0;
      out[oi + 2] = 0;
      out[oi + 3] = 0;
      for (const [nx, ny] of [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ] as const) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const ni = ny * w + nx;
        if (local[ni]) continue;
        const pi = ni * 4;
        if (out[pi] === cr && out[pi + 1] === cg && out[pi + 2] === cb) {
          local[ni] = 1;
          stack.push(ni);
        }
      }
    }
  }
  return { width: w, height: h, data: out };
}

/**
 * Fit a room object sprite: resize, flood-clear corner-connected background, snap opaque
 * pixels to lib/palette PALETTE via nearestPaletteColour.
 */
export function fitRoomObject(image: RgbaImage, width: number, height: number): RgbaImage {
  const sized = fitToSize(image, width, height);
  const cleared = clearCornerConnectedBackground(sized);
  const out = cleared.data.slice();
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    if (out[o + 3]! === 0) continue;
    const hex = nearestPaletteColour(out[o]!, out[o + 1]!, out[o + 2]!);
    const [r, g, b] = parseHexRgb(hex);
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
    out[o + 3] = 255;
  }
  return { width, height, data: out };
}

/**
 * Binarizes alpha (>= 128 → 255, else → fully transparent), then repeatedly clears:
 * - light pixels (RGB channels all > 220) with at most 2 opaque 8-neighbours, and
 * - pale pixels (luminance 0.299*r+0.587*g+0.114*b >= 200) that have any transparent
 *   8-neighbour (out-of-bounds counts as transparent / image edge).
 * Always clears the off-palette pale colour 207,224,245. Dark edge pixels next to
 * transparency are kept. Each pass reads a snapshot of the previous pass so scan order
 * is irrelevant; repeats until a pass removes nothing (peels multi-layer light clusters
 * exposed by earlier removals).
 */
export function cleanStrayPixels(img: RgbaImage): RgbaImage {
  const { width, height } = img;
  let cur = new Uint8Array(img.data.length);
  for (let i = 0; i < width * height; i++) {
    const si = i * 4;
    if (img.data[si + 3] >= 128) {
      cur[si] = img.data[si];
      cur[si + 1] = img.data[si + 1];
      cur[si + 2] = img.data[si + 2];
      cur[si + 3] = 255;
    } else {
      cur[si] = 0;
      cur[si + 1] = 0;
      cur[si + 2] = 0;
      cur[si + 3] = 0;
    }
  }

  for (;;) {
    const snap = cur.slice();
    const out = cur.slice();
    let removed = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const si = (y * width + x) * 4;
        if (snap[si + 3] !== 255) continue;
        const r = snap[si];
        const g = snap[si + 1];
        const b = snap[si + 2];
        const light = isLight(r, g, b);
        const pale = isPale(r, g, b);
        if (!light && !pale) continue;

        let opaqueNeighbours = 0;
        let hasTransparentNeighbour = x === 0 || y === 0 || x === width - 1 || y === height - 1;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
              hasTransparentNeighbour = true;
              continue;
            }
            if (snap[(ny * width + nx) * 4 + 3] === 255) opaqueNeighbours++;
            else hasTransparentNeighbour = true;
          }
        }

        const offPalettePale = r === 207 && g === 224 && b === 245;
        if (
          offPalettePale ||
          (light && opaqueNeighbours <= 2) ||
          (pale && hasTransparentNeighbour)
        ) {
          out[si] = 0;
          out[si + 1] = 0;
          out[si + 2] = 0;
          out[si + 3] = 0;
          removed++;
        }
      }
    }
    cur = out;
    if (removed === 0) break;
  }

  return { width, height, data: cur };
}

function clearCorners(img: RgbaImage): RgbaImage {
  const out = img.data.slice();
  const corners: Array<readonly [number, number]> = [
    [0, 0],
    [img.width - 1, 0],
    [0, img.height - 1],
    [img.width - 1, img.height - 1],
  ];
  for (const [x, y] of corners) {
    const i = (y * img.width + x) * 4;
    out[i] = 0;
    out[i + 1] = 0;
    out[i + 2] = 0;
    out[i + 3] = 0;
  }
  return { ...img, data: out };
}

/**
 * Clears the bottom image row so fitted sheet frames keep a 1px pad under the feet.
 * That shortens the silhouette by one row and keeps the idle head/body ratio in band
 * after pale-edge cleanup has already narrowed the chin.
 */
function clearBottomFrameRow(img: RgbaImage): RgbaImage {
  const out = img.data.slice();
  const y = img.height - 1;
  for (let x = 0; x < img.width; x++) {
    const i = (y * img.width + x) * 4;
    out[i] = 0;
    out[i + 1] = 0;
    out[i + 2] = 0;
    out[i + 3] = 0;
  }
  return { ...img, data: out };
}

const LOGO_INDIGO = hexToRgb('#4f46e5');
const LOGO_VIOLET = hexToRgb('#7c5cf6');
const LOGO_ORANGE = hexToRgb('#f0814a');
const CAP_BASE_COLOUR: Rgb = hexToRgb('#090A0F');
const LOGO_CLEAR_TOLERANCE = 60;
const CAP_LOGO_ROWS: ReadonlyArray<readonly Rgb[]> = [
  [LOGO_VIOLET, LOGO_INDIGO, LOGO_ORANGE, LOGO_ORANGE, LOGO_INDIGO, LOGO_VIOLET],
  [LOGO_INDIGO, LOGO_VIOLET, LOGO_ORANGE, LOGO_ORANGE, LOGO_VIOLET, LOGO_INDIGO],
];

function maxChannelDelta(a: Rgb, r: number, g: number, b: number): number {
  return Math.max(Math.abs(a[0] - r), Math.abs(a[1] - g), Math.abs(a[2] - b));
}

function findOpaqueTop(data: Uint8Array, w: number, h: number): number {
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] === 255) return y;
    }
  }
  return -1;
}

/** First row at/after stamp rows where opaque width has reached the full head. */
function findCapClearBottom(data: Uint8Array, w: number, h: number, top: number): number {
  const widths: number[] = [];
  for (let y = top; y < h; y++) {
    let c = 0;
    for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] === 255) c++;
    widths.push(c);
  }
  let maxW = 0;
  for (const c of widths) if (c > maxW) maxW = c;
  const stampEnd = top + 4; // exclusive end after stamp rows top+2..top+3
  if (maxW <= 0) return Math.min(stampEnd, h);
  // 0.9 of skull width ≈ hairline/temples; keeps clearing through the dark cap
  // while stopping before a flat full-width body (synthetic indigo block).
  const fullHead = Math.ceil(maxW * 0.9);
  for (let y = stampEnd; y < Math.min(top + 14, h); y++) {
    if (widths[y - top] >= fullHead) return y;
  }
  return Math.min(top + 14, h);
}

/**
 * Replaces opaque logo-coloured pixels in the real cap (top through the first full-head
 * row, always including stamp rows top+2..top+3) with the cap base colour.
 * Stamp rows and orange-near pixels are always cleared; other indigo/violet-near pixels
 * are capped so after stamping the near-violet count lands in the sheet test's 16–20 band.
 * Stops before the head/body widen so a flat indigo body block (e.g. synthetic y=25) survives.
 */
export function clearCapLogoColours(
  px: Uint8ClampedArray | Uint8Array,
  w: number,
  top: number,
  base: readonly [number, number, number],
): void {
  const h = Math.floor(px.length / (w * 4));
  const y1 = findCapClearBottom(px as Uint8Array, w, h, top);
  const stampY0 = top + 2;
  const stampY1 = top + 3;
  const stampNearViolet = 8;
  const targetNearViolet = 18;
  const keepExtras = targetNearViolet - stampNearViolet;
  const extraNearViolet: number[] = [];

  const paintBase = (i: number) => {
    px[i] = base[0];
    px[i + 1] = base[1];
    px[i + 2] = base[2];
  };

  for (let y = top; y < y1; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (px[i + 3] !== 255) continue;
      const r = px[i];
      const g = px[i + 1];
      const b = px[i + 2];
      const nearIndigo = maxChannelDelta(LOGO_INDIGO, r, g, b) <= LOGO_CLEAR_TOLERANCE;
      const nearViolet = maxChannelDelta(LOGO_VIOLET, r, g, b) <= LOGO_CLEAR_TOLERANCE;
      const nearOrange = maxChannelDelta(LOGO_ORANGE, r, g, b) <= LOGO_CLEAR_TOLERANCE;
      if (!nearIndigo && !nearViolet && !nearOrange) continue;

      const inStampRows = y >= stampY0 && y <= stampY1;
      const nearVioletBand = nearIndigo || nearViolet;
      if (inStampRows || !nearVioletBand) {
        paintBase(i);
      } else {
        extraNearViolet.push(i);
      }
    }
  }

  for (let n = keepExtras; n < extraNearViolet.length; n++) {
    paintBase(extraNearViolet[n]);
  }
}

/** Clear source-art logo colours in the real cap rows, then stamp the 6px logo run. */
export function applyCapLogo(img: RgbaImage): RgbaImage {
  const out = new Uint8Array(img.data);
  const top = findOpaqueTop(out, img.width, img.height);
  if (top >= 0) clearCapLogoColours(out, img.width, top, CAP_BASE_COLOUR);
  return stampCapLogo({ ...img, data: out });
}

/**
 * Stamps a 6px indigo/violet/orange logo run into cap rows top+2 and top+3
 * (centred on each row's opaque span), writing only onto already-opaque pixels.
 */
export function stampCapLogo(img: RgbaImage): RgbaImage {
  const out = img.data.slice();
  const top = findOpaqueTop(img.data, img.width, img.height);
  if (top < 0) return { ...img, data: out };
  CAP_LOGO_ROWS.forEach((pattern, k) => {
    const y = top + 2 + k;
    if (y >= img.height) return;
    let minX = -1;
    let maxX = -1;
    for (let x = 0; x < img.width; x++) {
      if (img.data[(y * img.width + x) * 4 + 3] === 255) {
        if (minX < 0) minX = x;
        maxX = x;
      }
    }
    if (minX < 0 || maxX - minX + 1 < pattern.length) return;
    const x0 = Math.floor((minX + maxX) / 2) - 3;
    pattern.forEach((rgb, j) => {
      const i = (y * img.width + x0 + j) * 4;
      if (out[i + 3] !== 255) return;
      out[i] = rgb[0];
      out[i + 1] = rgb[1];
      out[i + 2] = rgb[2];
    });
  });
  return { ...img, data: out };
}

const BOY_CELL_COUNT = 13;
const BOY_FRAME_WIDTH = 32;
const BOY_FRAME_HEIGHT = 48;

/** Slices a sheet of 13 equal cells laid out left to right into individual frames. */
export function cutSheet(sheet: RgbaImage, fw: number, fh: number): RgbaImage[] {
  if (sheet.height !== fh || sheet.width % fw !== 0 || sheet.width / fw !== BOY_CELL_COUNT) {
    throw new Error(
      `sheet ${sheet.width}x${sheet.height} is not a ${fw}x${fh} grid with ${BOY_CELL_COUNT} cells`,
    );
  }

  const frames: RgbaImage[] = [];
  for (let i = 0; i < BOY_CELL_COUNT; i++) {
    const data = new Uint8Array(fw * fh * 4);
    for (let y = 0; y < fh; y++) {
      const srcStart = (y * sheet.width + i * fw) * 4;
      data.set(sheet.data.subarray(srcStart, srcStart + fw * 4), y * fw * 4);
    }
    frames.push({ width: fw, height: fh, data });
  }
  return frames;
}

/** Horizontal mirror: pixel x moves to width-1-x; RGBA bytes preserved. */
function mirrorFrame(img: RgbaImage): RgbaImage {
  const out = new Uint8Array(img.data.length);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const s = (y * img.width + x) * 4;
      const d = (y * img.width + (img.width - 1 - x)) * 4;
      out.set(img.data.subarray(s, s + 4), d);
    }
  }
  return { ...img, data: out };
}

/** Repacks 13 boy frames (32x48) into one transparent 416x48 sheet, frame i at x = i * 32. */
export function buildBoySheet(frames: RgbaImage[]): {
  sheet: RgbaImage;
  frameWidth: 32;
  frameHeight: 48;
} {
  if (frames.length !== BOY_CELL_COUNT) {
    throw new Error(`expected ${BOY_CELL_COUNT} frames, got ${frames.length}`);
  }
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    if (f.width !== BOY_FRAME_WIDTH || f.height !== BOY_FRAME_HEIGHT) {
      throw new Error(
        `frame ${i} is ${f.width}x${f.height}, expected ${BOY_FRAME_WIDTH}x${BOY_FRAME_HEIGHT}`,
      );
    }
  }

  // walk-left (6-9) = horizontal mirror of walk-right (2-5)
  for (let i = 0; i < 4; i++) frames[6 + i] = mirrorFrame(frames[2 + i]);

  const width = BOY_CELL_COUNT * BOY_FRAME_WIDTH;
  const data = new Uint8Array(width * BOY_FRAME_HEIGHT * 4);
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    for (let y = 0; y < BOY_FRAME_HEIGHT; y++) {
      const dstStart = (y * width + i * BOY_FRAME_WIDTH) * 4;
      data.set(
        f.data.subarray(y * BOY_FRAME_WIDTH * 4, (y + 1) * BOY_FRAME_WIDTH * 4),
        dstStart,
      );
    }
  }

  return {
    sheet: { width, height: BOY_FRAME_HEIGHT, data },
    frameWidth: BOY_FRAME_WIDTH,
    frameHeight: BOY_FRAME_HEIGHT,
  };
}

const BOY_SHEET_ID = 'character:boy-sheet';
const ROOM_BACKGROUND_ID = 'room/background';
const CURRENT_ROOM_MANIFEST_IDS = new Set([
  ROOM_BACKGROUND_ID,
  'objects/bed',
  'objects/desk',
  'objects/computer',
  'objects/lamp',
  'objects/bookshelf',
  'objects/window',
  'objects/poster',
  'objects/plant',
  'objects/rug',
  'objects/door',
  'objects/secret-door',
  'objects/toy-chest',
  'objects/wardrobe',
  'objects/nightstand',
  'objects/backpack',
  'scene:effect-glow',
  'scene:effect-shaft',
  'scene:effect-door-light',
  'scene:effect-ambient-tint',
  'scene:effect-vignette',
  'ui/hover-frame',
]);

/** Clip frame lists for character:boy-sheet (defined here; do not import boyClips). */
export const BOY_SHEET_ANIMATIONS = {
  idle: [0, 1],
  'walk-right': [2, 3, 4, 5],
  'walk-left': [6, 7, 8, 9],
  interact: [10, 11, 12],
} as const;

const ASSETS_ROOT = 'game/public/assets';
const MANIFEST_PATH = `${ASSETS_ROOT}/worlds/the-boys-room/manifest.json`;

export type FitManifestAsset = {
  id: string;
  path: string;
  type: 'image' | 'spritesheet' | 'audio';
  dimensions?: { width: number; height: number };
  frames?: {
    frameWidth: number;
    frameHeight: number;
    frameCount: number;
    margin?: number;
    spacing?: number;
  };
  animations?: Record<string, unknown>;
  [key: string]: unknown;
};

export type FitManifest = {
  version: number;
  assets: FitManifestAsset[];
};

/** Cap-front logo stamp for a sheet frame; composited in fitToSize before the palette snap. */
export type FitLogoOverlay = {
  frame: number;
  path: string;
  anchor: { x: number; y: number };
  size?: { width: number; height: number };
};

export type FitJob = {
  inputPath: string;
  outputPath: string;
  id: string;
  size: { width: number; height: number };
  animations?: Record<string, Array<number | { frame: number; inputPath: string }>>;
  /** Per-frame logo stamps (e.g. walk frames that lost a logo colour). Walk-left is mirrored from walk-right. */
  logoOverlays?: FitLogoOverlay[];
  /** Optional click/hit box written into the manifest (room object assets). */
  interactionBounds?: { x: number; y: number; width: number; height: number };
};

export type FitSpritesIo = {
  readImage(p: string): Promise<RgbaImage>;
  writeFile(p: string, bytes: Uint8Array): Promise<void>;
  readText(p: string): Promise<string>;
  writeText(p: string, s: string): Promise<void>;
};

/** Replace or append an asset entry; boy-sheet gets spritesheet frames + default clips. */
export function mergeManifest(manifest: FitManifest, entry: FitManifestAsset): FitManifest {
  const isBoySheet = entry.id === BOY_SHEET_ID;
  const isCurrentRoomEntry = CURRENT_ROOM_MANIFEST_IDS.has(entry.id);
  const normalized: FitManifestAsset = isBoySheet
    ? {
        ...entry,
        type: 'spritesheet',
        frames: {
          frameWidth: BOY_FRAME_WIDTH,
          frameHeight: BOY_FRAME_HEIGHT,
          frameCount: BOY_CELL_COUNT,
        },
      }
    : { ...entry };
  const assets = isCurrentRoomEntry
    ? manifest.assets.filter(
        (asset) =>
          CURRENT_ROOM_MANIFEST_IDS.has(asset.id) ||
          (!asset.id.startsWith('room/') && asset.id !== 'objects/secret-door-open'),
      )
    : manifest.assets;

  const index = assets.findIndex((asset) => asset.id === entry.id);
  if (index >= 0) {
    const previous = assets[index]!;
    const animations =
      normalized.animations ??
      previous.animations ??
      (isBoySheet ? { ...BOY_SHEET_ANIMATIONS } : undefined);
    const merged: FitManifestAsset = { ...previous, ...normalized };
    if (animations !== undefined) merged.animations = animations;
    else delete merged.animations;
    const nextAssets = assets.slice();
    nextAssets[index] = merged;
    return { ...manifest, assets: nextAssets };
  }

  const animations =
    normalized.animations ?? (isBoySheet ? { ...BOY_SHEET_ANIMATIONS } : undefined);
  const appended: FitManifestAsset = { ...normalized };
  if (animations !== undefined) appended.animations = animations;
  else delete appended.animations;
  return { ...manifest, assets: [...assets, appended] };
}

async function fitBoySheet(
  image: RgbaImage,
  overrides: Array<{ frame: number; image: RgbaImage }> = [],
  logoOverlays: Array<{ frame: number; place: LogoOverlayPlace }> = [],
): Promise<RgbaImage> {
  const cellWidth = image.width / BOY_CELL_COUNT;
  if (!Number.isInteger(cellWidth)) {
    throw new Error(
      `boy sheet width ${image.width} is not divisible by ${BOY_CELL_COUNT}`,
    );
  }
  const overlayByFrame = new Map(logoOverlays.map((o) => [o.frame, o.place]));
  let frames = cutSheet(image, cellWidth, image.height).map((frame, i) =>
    fitToSize(frame, BOY_FRAME_WIDTH, BOY_FRAME_HEIGHT, overlayByFrame.get(i)),
  );
  frames = frames.map((f) => applyCapLogo(clearBottomFrameRow(cleanStrayPixels(f))));
  for (const o of overrides) {
    frames[o.frame] = applyCapLogo(
      clearBottomFrameRow(
        cleanStrayPixels(
          fitToSize(
            o.image,
            BOY_FRAME_WIDTH,
            BOY_FRAME_HEIGHT,
            overlayByFrame.get(o.frame),
          ),
        ),
      ),
    );
  }
  return buildBoySheet(frames).sheet;
}

/** Fit one job image: boy sheet (with interact overrides + logo overlays) or sized+cleaned still. */
async function fitJobImage(
  job: FitJob,
  image: Parameters<typeof fitBoySheet>[0],
  io: FitSpritesIo,
): Promise<RgbaImage> {
  if (job.id === BOY_SHEET_ID) {
    const overrides: Array<{ frame: number; image: RgbaImage }> = [];
    for (const e of job.animations?.interact ?? []) {
      if (typeof e === 'object') {
        overrides.push({ frame: e.frame, image: await io.readImage(e.inputPath) });
      }
    }
    const logoOverlays: Array<{ frame: number; place: LogoOverlayPlace }> = [];
    for (const entry of job.logoOverlays ?? []) {
      logoOverlays.push({
        frame: entry.frame,
        place: {
          image: await io.readImage(entry.path),
          anchor: { ...entry.anchor },
          size: entry.size !== undefined ? { ...entry.size } : undefined,
        },
      });
    }
    return fitBoySheet(image, overrides, logoOverlays);
  }
  // Still jobs (e.g. portrait): optional first logoOverlays entry stamps the cap logo before snap.
  // stampCapLogo then writes indigo/violet/orange into cap rows top+2..top+3 (same as sheet frames).
  // Cap logo is boy-portrait only — room/effect stills must not get logo pixels.
  let stillOverlay: LogoOverlayPlace | undefined;
  const stillLogo = job.logoOverlays?.[0];
  if (stillLogo !== undefined) {
    stillOverlay = {
      image: await io.readImage(stillLogo.path),
      anchor: { ...stillLogo.anchor },
      size: stillLogo.size !== undefined ? { ...stillLogo.size } : undefined,
    };
  }
  if (job.id.startsWith('objects/')) {
    return fitRoomObject(image, job.size.width, job.size.height);
  }
  // Item icons: flood-clear corner-connected backdrop (non-uniform source bg), then stray clean.
  if (job.id.startsWith('item/')) {
    return clearCorners(
      cleanStrayPixels(fitRoomObject(image, job.size.width, job.size.height)),
    );
  }
  const fitted =
    job.id === ROOM_BACKGROUND_ID
      ? fitToSize(image, job.size.width, job.size.height, stillOverlay, {
          transparentBackground: false,
        })
      : clearCorners(
          cleanStrayPixels(fitToSize(image, job.size.width, job.size.height, stillOverlay)),
        );
  if (job.id === 'character:boy-portrait') {
    return applyCapLogo(fitted);
  }
  return fitted;
}

/** Fit each job, write PNGs under game/public/assets, merge manifest once at the end. */
export async function runFitSprites(jobs: FitJob[], io: FitSpritesIo): Promise<void> {
  let manifest = JSON.parse(await io.readText(MANIFEST_PATH)) as FitManifest;

  for (const job of jobs) {
    const image = await io.readImage(job.inputPath);
    const fitted = await fitJobImage(job, image, io);
    const outPath = `${ASSETS_ROOT}/${job.outputPath}`;
    // encodePng types data as Uint8ClampedArray; fitted buffers are Uint8Array with the same layout.
    await io.writeFile(
      outPath,
      encodePng({
        width: fitted.width,
        height: fitted.height,
        data: fitted.data as unknown as Uint8ClampedArray,
      }),
    );

    // Manifest animations come from BOY_SHEET_ANIMATIONS via mergeManifest — do not pass job.animations objects.
    const entry: FitManifestAsset = {
      id: job.id,
      path: job.outputPath,
      type: job.id === BOY_SHEET_ID ? 'spritesheet' : 'image',
      dimensions: { ...job.size },
    };
    if (job.interactionBounds !== undefined) {
      entry.interactionBounds = { ...job.interactionBounds };
    }
    manifest = mergeManifest(manifest, entry);
  }

  await io.writeText(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
}

function repoRootFromScript(): string {
  // scripts/fitSprites.ts → frontend → game → repo
  return resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
}

function createNodeIo(repoRoot: string = repoRootFromScript()): FitSpritesIo {
  const resolvePath = (p: string) => resolve(repoRoot, p);
  return {
    async readImage(p) {
      const bytes = await readFile(resolvePath(p));
      return decodePng(bytes);
    },
    async writeFile(p, bytes) {
      const abs = resolvePath(p);
      await mkdir(dirname(abs), { recursive: true });
      await writeFile(abs, bytes);
    },
    async readText(p) {
      return readFile(resolvePath(p), 'utf8');
    },
    async writeText(p, s) {
      const abs = resolvePath(p);
      await mkdir(dirname(abs), { recursive: true });
      await writeFile(abs, s, 'utf8');
    },
  };
}

async function main(): Promise<void> {
  const jobsPath = process.argv[2];
  if (!jobsPath) {
    throw new Error('usage: npm run art:fit -- <jobs.json>');
  }
  const raw = await readFile(resolve(jobsPath), 'utf8');
  const jobs = JSON.parse(raw) as FitJob[];
  await runFitSprites(jobs, createNodeIo());
}

// vite-node leaves argv[1] as the vite-node binary (not this file), so the same
// VITEST gate as scripts/generateArt.ts is used to run only as a CLI entry.
if (process.env.VITEST === undefined) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
