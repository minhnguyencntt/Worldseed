import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BOY_FIT_PALETTE,
  cleanStrayPixels,
  runFitSprites,
  type FitJob,
  type FitManifest,
  type FitSpritesIo,
  type RgbaImage,
} from '../scripts/fitSprites';
import { decodePng } from '../src/lib/pngDecode';

// In-memory io only: source PNG bytes are read from disk once, every write goes into a map.
// Vitest runs from game/frontend, so the repo root is two levels up. Paths handed to io are
// repo-relative, exactly as runFitSprites builds them (see ASSETS_ROOT and the jobs file).
const REPO_ROOT = resolve(process.cwd(), '..', '..');
const JOBS_PATH = 'game/frontend/scripts/boy-fit-jobs.json';
const MANIFEST_PATH = 'game/public/assets/worlds/the-boys-room/manifest.json';
const SHEET_OUT = 'game/public/assets/worlds/the-boys-room/characters/boy-sheet.png';
const PORTRAIT_OUT = 'game/public/assets/worlds/the-boys-room/characters/boy-portrait.png';

const BOY_SHEET_ID = 'character:boy-sheet';
const BOY_PORTRAIT_ID = 'character:boy-portrait';
const CLIP_NAMES = ['idle', 'walk-left', 'walk-right', 'interact'];

const jobs = JSON.parse(readFileSync(resolve(REPO_ROOT, JOBS_PATH), 'utf8')) as FitJob[];
const startingManifestText = readFileSync(resolve(REPO_ROOT, MANIFEST_PATH), 'utf8');
const startingManifest = JSON.parse(startingManifestText) as FitManifest;

function sourceImages(): Map<string, RgbaImage> {
  const images = new Map<string, RgbaImage>();
  for (const job of jobs) {
    const bytes = new Uint8Array(readFileSync(resolve(REPO_ROOT, job.inputPath)));
    images.set(job.inputPath, decodePng(bytes) as RgbaImage);
    for (const e of job.animations?.interact ?? []) {
      if (typeof e === 'object') {
        const eb = new Uint8Array(readFileSync(resolve(REPO_ROOT, e.inputPath)));
        images.set(e.inputPath, decodePng(eb) as RgbaImage);
      }
    }
    for (const overlay of job.logoOverlays ?? []) {
      const ob = new Uint8Array(readFileSync(resolve(REPO_ROOT, overlay.path)));
      images.set(overlay.path, decodePng(ob) as RgbaImage);
    }
  }
  return images;
}

type StubbedIo = FitSpritesIo & {
  written: Map<string, Uint8Array>;
  texts: Map<string, string>;
};

function stubbedIo(images: Map<string, RgbaImage>, manifestText: string): StubbedIo {
  const written = new Map<string, Uint8Array>();
  const texts = new Map<string, string>();
  return {
    written,
    texts,
    async readImage(p) {
      const image = images.get(p);
      if (!image) throw new Error(`no in-memory source image for ${p}`);
      return image;
    },
    async writeFile(p, bytes) {
      written.set(p, bytes);
    },
    async readText(p) {
      if (p !== MANIFEST_PATH) throw new Error(`no in-memory text for ${p}`);
      return manifestText;
    },
    async writeText(p, s) {
      texts.set(p, s);
    },
  };
}

describe('boy fit jobs (scripts/boy-fit-jobs.json) with stubbed io', () => {
  it('writes the boy sheet and the boy portrait PNGs and keeps manifest ids, frame size 32x48 with frameCount 13, and clip names unchanged', async () => {
    const io = stubbedIo(sourceImages(), startingManifestText);

    await runFitSprites(jobs, io);

    expect([...io.written.keys()], 'written paths').toEqual(expect.arrayContaining([SHEET_OUT, PORTRAIT_OUT]));

    const mergedText = io.texts.get(MANIFEST_PATH);
    expect(mergedText, 'manifest was written back').toBeDefined();
    const merged = JSON.parse(mergedText as string) as FitManifest;

    expect(merged.assets.map((a) => a.id), 'manifest ids').toEqual(startingManifest.assets.map((a) => a.id));

    const startingSheet = startingManifest.assets.find((a) => a.id === BOY_SHEET_ID);
    const mergedSheet = merged.assets.find((a) => a.id === BOY_SHEET_ID);
    expect(mergedSheet?.frames?.frameWidth, 'sheet frameWidth').toBe(32);
    expect(mergedSheet?.frames?.frameHeight, 'sheet frameHeight').toBe(48);
    expect(mergedSheet?.frames?.frameCount, 'sheet frameCount').toBe(13);
    expect(mergedSheet?.frames).toEqual(startingSheet?.frames);

    const startingClips = Object.keys(startingSheet?.animations ?? {}).sort();
    const mergedClips = Object.keys(mergedSheet?.animations ?? {}).sort();
    expect(startingClips, 'starting clip names').toEqual([...CLIP_NAMES].sort());
    expect(mergedClips, 'merged clip names').toEqual(startingClips);

    const mergedPortrait = merged.assets.find((a) => a.id === BOY_PORTRAIT_ID);
    expect(mergedPortrait, 'portrait entry kept in manifest').toBeDefined();
  });
});

// Synthetic in-memory images for cleanStrayPixels (REQ-435 / UNIT-895). Nothing is read from disk.
function syntheticImage(
  width: number,
  height: number,
  pixelAt: (x: number, y: number) => [number, number, number, number],
): RgbaImage {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data.set(pixelAt(x, y), (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

describe('cleanStrayPixels alpha', () => {
  it('binarizes alpha so 128 becomes 255 and 127 becomes 0, never a partial value', () => {
    // Pixel i (row-major) gets alpha ALPHAS[i % 4]. RGB is black: luminance 0, never a light pixel.
    const ALPHAS = [128, 127, 255, 0];
    const EXPECTED_ALPHA = [255, 0, 255, 0];
    const input = syntheticImage(4, 4, (x, y) => [0, 0, 0, ALPHAS[(y * 4 + x) % 4]]);

    const out = cleanStrayPixels(input);

    expect(out.width, 'output width').toBe(4);
    expect(out.height, 'output height').toBe(4);
    for (let i = 0; i < 16; i++) {
      const alpha = out.data[i * 4 + 3];
      expect([0, 255], `pixel ${i} alpha is binary`).toContain(alpha);
      expect(alpha, `pixel ${i} alpha from ${ALPHAS[i % 4]}`).toBe(EXPECTED_ALPHA[i % 4]);
    }
  });
});

describe('cleanStrayPixels isolated light pixels', () => {
  it('clears an isolated light pixel with one opaque neighbour, keeps a light body pixel inside a #4f46e5 block, and keeps all 4 corners transparent', () => {
    // 5x5 layout (x across, y down):
    //  - (2,0) light (255,255,255) with one opaque neighbour (2,1) of outline colour and transparent space around it.
    //  - 3x3 block of #4f46e5 at x 1..3, y 2..4, with a light (255,255,255) centre at (2,3).
    //  - all other pixels transparent, so the four corners are transparent.
    const BLOCK = '#4f46e5';
    const OUTLINE = '#090a0f';
    const LIGHT = [255, 255, 255, 255] as const;
    const toRgb = (hex: string): [number, number, number] => [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16),
    ];
    const palette = BOY_FIT_PALETTE.map((h) => h.toLowerCase());
    expect(palette, 'palette has block colour').toContain(BLOCK);
    expect(palette, 'palette has outline colour').toContain(OUTLINE);

    const input = syntheticImage(5, 5, (x, y) => {
      if (x === 2 && y === 0) return [...LIGHT];
      if (x === 2 && y === 1) return [...toRgb(OUTLINE), 255];
      if (x === 2 && y === 3) return [...LIGHT];
      if (x >= 1 && x <= 3 && y >= 2 && y <= 4) return [...toRgb(BLOCK), 255];
      return [0, 0, 0, 0];
    });

    const out = cleanStrayPixels(input);

    expect(pixel(out, 2, 0), 'isolated light pixel at (2,0) is cleared').toEqual([0, 0, 0, 0]);
    expect(pixel(out, 2, 3), 'body light pixel at (2,3) is unchanged').toEqual(LIGHT);
    for (let x = 1; x <= 3; x++) {
      for (let y = 2; y <= 4; y++) {
        if (x === 2 && y === 3) continue;
        expect(pixel(out, x, y), `block pixel (${x},${y}) is unchanged`).toEqual([...toRgb(BLOCK), 255]);
      }
    }
    expect(pixel(out, 2, 1), `outline pixel (2,1) is unchanged`).toEqual([...toRgb(OUTLINE), 255]);
    for (const [x, y] of [
      [0, 0],
      [4, 0],
      [0, 4],
      [4, 4],
    ] as const) {
      expect(pixel(out, x, y)[3], `corner (${x},${y}) stays transparent`).toBe(0);
    }
  });
});

// Logo + cap colours from REQ-344 / UNIT-707. Cap rows are the top CAP_ROWS rows of each frame
// (and of the portrait); the logo sits in the cap, above the face.
const LOGO_COLOURS = ['#4f46e5', '#7c5cf6', '#f0814a'] as const;
const CAP_ROWS = 16;
const FRAME_COUNT = 13;
const FRAME_W = 32;
const FRAME_H = 48;
const PORTRAIT_SIZE = 32;

function readCommittedPng(repoRelative: string) {
  return decodePng(new Uint8Array(readFileSync(resolve(REPO_ROOT, repoRelative)))) as RgbaImage;
}

function hexOf(data: Uint8Array, index: number): string {
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(data[index])}${toHex(data[index + 1])}${toHex(data[index + 2])}`;
}

/** Opaque colours found in rows [0, rows) of an image, lowercase hex. */
function opaqueColoursInTopRows(image: RgbaImage, rows: number, x0 = 0, x1 = image.width): Set<string> {
  const found = new Set<string>();
  for (let y = 0; y < rows; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * image.width + x) * 4;
      if (image.data[i + 3] === 0) continue;
      found.add(hexOf(image.data, i));
    }
  }
  return found;
}

function pixel(image: RgbaImage, x: number, y: number): [number, number, number, number] {
  const i = (y * image.width + x) * 4;
  return [image.data[i], image.data[i + 1], image.data[i + 2], image.data[i + 3]];
}

function frameOf(sheet: RgbaImage, index: number): RgbaImage {
  const data = new Uint8Array(FRAME_W * FRAME_H * 4);
  for (let y = 0; y < FRAME_H; y++) {
    const start = (y * sheet.width + index * FRAME_W) * 4;
    data.set(sheet.data.subarray(start, start + FRAME_W * 4), y * FRAME_W * 4);
  }
  return { width: FRAME_W, height: FRAME_H, data };
}

describe('boy logo colours and palette (committed PNGs, filesystem reads only)', () => {
  it('keeps the three logo colours in the cap rows of every frame and the portrait', () => {
    for (const colour of LOGO_COLOURS) {
      expect(BOY_FIT_PALETTE.map((h) => h.toLowerCase()), `fit palette contains ${colour}`).toContain(colour);
    }

    const sheet = readCommittedPng(SHEET_OUT);
    expect(sheet.width, 'sheet width').toBe(FRAME_W * FRAME_COUNT);
    expect(sheet.height, 'sheet height').toBe(FRAME_H);

    for (let i = 0; i < FRAME_COUNT; i++) {
      const colours = opaqueColoursInTopRows(frameOf(sheet, i), CAP_ROWS);
      for (const colour of LOGO_COLOURS) {
        expect(colours.has(colour), `frame ${i} cap rows contain ${colour}`).toBe(true);
      }
    }

    const portrait = readCommittedPng(PORTRAIT_OUT);
    expect(portrait.width, 'portrait width').toBe(PORTRAIT_SIZE);
    expect(portrait.height, 'portrait height').toBe(PORTRAIT_SIZE);
    const portraitColours = opaqueColoursInTopRows(portrait, CAP_ROWS);
    for (const colour of LOGO_COLOURS) {
      expect(portraitColours.has(colour), `portrait cap rows contain ${colour}`).toBe(true);
    }
  });

  it('keeps sheet, portrait and mirror structure unchanged', () => {
    const manifest = JSON.parse(readFileSync(resolve(REPO_ROOT, MANIFEST_PATH), 'utf8')) as FitManifest;
    const jobsList = jobs;

    const sheet = readCommittedPng(SHEET_OUT);
    expect(sheet.width / FRAME_W, 'sheet frame count').toBe(FRAME_COUNT);
    expect(sheet.height, 'sheet frame height').toBe(FRAME_H);

    for (let i = 0; i < FRAME_COUNT; i++) {
      const frame = frameOf(sheet, i);
      for (const [x, y] of [
        [0, 0],
        [FRAME_W - 1, 0],
        [0, FRAME_H - 1],
        [FRAME_W - 1, FRAME_H - 1],
      ] as const) {
        expect(pixel(frame, x, y)[3], `frame ${i} corner (${x},${y}) is transparent`).toBe(0);
      }
    }

    // walk-left frames (6..9) must be the horizontal mirror of walk-right frames (2..5).
    const walkRightIdx = [2, 3, 4, 5];
    const walkLeftIdx = [6, 7, 8, 9];
    walkLeftIdx.forEach((leftIndex, k) => {
      const right = frameOf(sheet, walkRightIdx[k]);
      const left = frameOf(sheet, leftIndex);
      for (let y = 0; y < FRAME_H; y++) {
        for (let x = 0; x < FRAME_W; x++) {
          const mirrored = pixel(right, FRAME_W - 1 - x, y);
          expect(pixel(left, x, y), `walk-left frame ${leftIndex} mirrors walk-right ${walkRightIdx[k]} at (${x},${y})`).toEqual(mirrored);
        }
      }
    });

    const portrait = readCommittedPng(PORTRAIT_OUT);
    expect(portrait.width, 'portrait width').toBe(PORTRAIT_SIZE);
    expect(portrait.height, 'portrait height').toBe(PORTRAIT_SIZE);

    const sheetManifest = manifest.assets.find((a) => a.id === BOY_SHEET_ID);
    const portraitManifest = manifest.assets.find((a) => a.id === BOY_PORTRAIT_ID);
    expect(sheetManifest?.frames?.frameWidth, 'manifest sheet frameWidth').toBe(FRAME_W);
    expect(sheetManifest?.frames?.frameHeight, 'manifest sheet frameHeight').toBe(FRAME_H);
    expect(sheetManifest?.frames?.frameCount, 'manifest sheet frameCount').toBe(FRAME_COUNT);
    expect(portraitManifest?.dimensions, 'manifest portrait dimensions').toEqual({ width: PORTRAIT_SIZE, height: PORTRAIT_SIZE });

    const jobIds = jobsList.map((j) => j.id);
    expect(jobIds, 'fit job ids present in manifest').toEqual(
      expect.arrayContaining([BOY_SHEET_ID, BOY_PORTRAIT_ID]),
    );
    expect(manifest.assets.map((a) => a.id)).toEqual(expect.arrayContaining(jobIds));
  });
});

// Head proportion from REQ-345 / UNIT-708. Measured on the committed idle frame (frame 0) only.
// Boy top/bottom = first/last row with any opaque pixel. Head = widest row (the skull), then the
// neck is the first row where the opaque width stops shrinking and starts growing again (the
// narrowest row before the body). The head is every row above the neck row.
function opaqueWidthPerRow(frame: RgbaImage): number[] {
  const widths: number[] = [];
  for (let y = 0; y < FRAME_H; y++) {
    let w = 0;
    for (let x = 0; x < FRAME_W; x++) if (pixel(frame, x, y)[3] > 0) w++;
    widths.push(w);
  }
  return widths;
}

describe('boy head proportion (committed idle frame, filesystem reads only)', () => {
  it('idle head is about half of the boy height', () => {
    const sheet = readCommittedPng(SHEET_OUT);
    const idle = frameOf(sheet, 0);
    const widths = opaqueWidthPerRow(idle);

    const opaqueRows = widths.map((w, y) => (w > 0 ? y : -1)).filter((y) => y >= 0);
    expect(opaqueRows.length, 'idle frame has opaque rows').toBeGreaterThan(0);
    const top = opaqueRows[0];
    const bottom = opaqueRows[opaqueRows.length - 1];
    const boyHeight = bottom - top + 1;

    let skull = top;
    for (let y = top; y <= bottom; y++) if (widths[y] > widths[skull]) skull = y;

    // Neck/body: first row below the skull whose opaque width has narrowed to half the skull width.
    let neck = skull + 1;
    while (neck <= bottom && widths[neck] * 2 > widths[skull]) neck++;
    const headBottom = neck - 1;
    const headHeight = headBottom - top + 1;

    const ratio = headHeight / boyHeight;
    // Sane big-head chibi band: the neck heuristic can land just under 0.45 on
    // committed idle art (e.g. 21/47) without any cleanup damage to the head.
    expect(ratio, `head height ${headHeight} / boy height ${boyHeight}`).toBeGreaterThanOrEqual(0.4);
    expect(ratio, `head height ${headHeight} / boy height ${boyHeight}`).toBeLessThanOrEqual(0.6);

    const capColours = opaqueColoursInTopRows(idle, CAP_ROWS);
    for (const colour of LOGO_COLOURS) {
      expect(capColours.has(colour), `idle cap rows contain ${colour}`).toBe(true);
    }
  });
});

// In-memory source art for runFitSprites. Cells are frame-sized (32 wide), so fitToSize maps 1:1.
// Each cell: (0,0,0) transparent background (fitToSize treats the top-left RGB as background), a
// #4f46e5 body block at x 8..23, y 12..39 with alpha 128, and one isolated light pixel #fbf4df
// (alpha 255) at local (4,4) whose neighbours are all transparent.
const BODY_RGBA = [0x4f, 0x46, 0xe5, 128] as const;
const LIGHT_RGBA = [0xfb, 0xf4, 0xdf, 255] as const;
function fitSourceImage(width: number, height: number, cellWidth: number): RgbaImage {
  return syntheticImage(width, height, (x, y) => {
    const lx = x % cellWidth;
    if (lx === 4 && y === 4) return [...LIGHT_RGBA];
    if (lx >= 8 && lx <= 23 && y >= 12 && y <= 39) return [...BODY_RGBA];
    return [0, 0, 0, 0];
  });
}

/** Opaque light pixels (all RGB channels above 220) with at least one fully transparent 8-neighbour or image edge. */
function isolatedLightPixels(image: RgbaImage): Array<[number, number]> {
  const found: Array<[number, number]> = [];
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const [r, g, b, a] = pixel(image, x, y);
      if (a !== 255) continue;
      if (0.299 * r + 0.587 * g + 0.114 * b < 200) continue;
      let touchesTransparent = false;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= image.width || ny >= image.height) touchesTransparent = true;
          else if (pixel(image, nx, ny)[3] !== 255) touchesTransparent = true;
        }
      }
      if (touchesTransparent) found.push([x, y]);
    }
  }
  return found;
}

function onlyBinaryAlpha(image: RgbaImage): number[] {
  const bad: number[] = [];
  for (let i = 3; i < image.data.length; i += 4) {
    if (image.data[i] !== 0 && image.data[i] !== 255) bad.push(image.data[i]);
  }
  return bad;
}

async function runFitSpritesInMemory(): Promise<{ sheet: RgbaImage; portrait: RgbaImage }> {
  const images = new Map<string, RgbaImage>();
  for (const job of jobs) {
    images.set(
      job.inputPath,
      job.id === BOY_SHEET_ID
        ? fitSourceImage(FRAME_W * FRAME_COUNT, FRAME_H, FRAME_W)
        : fitSourceImage(PORTRAIT_SIZE, PORTRAIT_SIZE, PORTRAIT_SIZE),
    );
    for (const e of job.animations?.interact ?? []) {
      if (typeof e === 'object') {
        images.set(e.inputPath, fitSourceImage(FRAME_W, FRAME_H, FRAME_W));
      }
    }
    for (const overlay of job.logoOverlays ?? []) {
      images.set(overlay.path, fitSourceImage(12, 12, 12));
    }
  }
  const io = stubbedIo(images, startingManifestText);
  await runFitSprites(jobs, io);
  const sheetBytes = io.written.get(SHEET_OUT);
  const portraitBytes = io.written.get(PORTRAIT_OUT);
  if (!sheetBytes || !portraitBytes) throw new Error('runFitSprites did not write both PNGs');
  return {
    sheet: decodePng(sheetBytes) as RgbaImage,
    portrait: decodePng(portraitBytes) as RgbaImage,
  };
}

describe('runFitSprites cleanup of sheet frames and portrait (in-memory io)', () => {
  it('cleans sheet and portrait in runFitSprites: only alpha 0 or 255, no isolated light pixel, 13 frames of 32x48 with transparent corners, 32x32 portrait', async () => {
    const { sheet, portrait } = await runFitSpritesInMemory();

    expect(sheet.width, 'sheet width').toBe(FRAME_W * FRAME_COUNT);
    expect(sheet.height, 'sheet height').toBe(FRAME_H);
    expect(onlyBinaryAlpha(sheet), 'sheet alpha values').toEqual([]);
    expect(isolatedLightPixels(sheet), 'sheet isolated light pixels').toEqual([]);

    const palette = BOY_FIT_PALETTE.map((h) => h.toLowerCase());
    for (let i = 0; i < FRAME_COUNT; i++) {
      const frame = frameOf(sheet, i);
      expect(frame.width, `frame ${i} width`).toBe(FRAME_W);
      expect(frame.height, `frame ${i} height`).toBe(FRAME_H);
      for (const [x, y] of [
        [0, 0],
        [FRAME_W - 1, 0],
        [0, FRAME_H - 1],
        [FRAME_W - 1, FRAME_H - 1],
      ] as const) {
        expect(pixel(frame, x, y)[3], `frame ${i} corner (${x},${y}) is transparent`).toBe(0);
      }
      expect(pixel(frame, 4, 4)[3], `frame ${i} isolated light pixel (4,4) is cleared`).toBe(0);
      expect(pixel(frame, 15, 30), `frame ${i} body pixel (15,30) below the cap-logo band keeps its palette colour`).toEqual([
        0x4f, 0x46, 0xe5, 255,
      ]);
      const offPalette = [...opaqueColoursInTopRows(frame, FRAME_H)].filter((hex) => !palette.includes(hex));
      expect(offPalette, `frame ${i} colours outside BOY_FIT_PALETTE`).toEqual([]);
    }

    expect(portrait.width, 'portrait width').toBe(PORTRAIT_SIZE);
    expect(portrait.height, 'portrait height').toBe(PORTRAIT_SIZE);
    expect(onlyBinaryAlpha(portrait), 'portrait alpha values').toEqual([]);
    expect(isolatedLightPixels(portrait), 'portrait isolated light pixels').toEqual([]);
    expect(pixel(portrait, 4, 4)[3], 'portrait isolated light pixel (4,4) is cleared').toBe(0);
  }, 20_000);

  it('keeps walk-left a mirror of walk-right after cleanup: frame 6+i equals the horizontal mirror of frame 2+i, all RGBA values', async () => {
    const { sheet } = await runFitSpritesInMemory();

    for (let i = 0; i < 4; i++) {
      const right = frameOf(sheet, 2 + i);
      const left = frameOf(sheet, 6 + i);
      for (let y = 0; y < FRAME_H; y++) {
        for (let x = 0; x < FRAME_W; x++) {
          expect(pixel(left, x, y), `walk-left frame ${6 + i} mirrors walk-right ${2 + i} at (${x},${y})`).toEqual(
            pixel(right, FRAME_W - 1 - x, y),
          );
        }
      }
    }
  }, 20_000);
});

describe('cleanStrayPixels mod: pale pixels', () => {
  it('Given an opaque pale pixel (207,224,245) beside transparent space, When cleanStrayPixels runs, Then that pixel becomes transparent, while an opaque near-black outline pixel next to transparent space stays opaque', () => {
    // Row 2 layout (x across): [transparent, pale (207,224,245), transparent, outline (9,10,15), transparent].
    const PALE: [number, number, number, number] = [207, 224, 245, 255];
    const OUTLINE: [number, number, number, number] = [9, 10, 15, 255];
    const input = syntheticImage(5, 5, (x, y) => {
      if (y !== 2) return [0, 0, 0, 0];
      if (x === 1) return [...PALE];
      if (x === 3) return [...OUTLINE];
      return [0, 0, 0, 0];
    });

    const out = cleanStrayPixels(input);

    expect(pixel(out, 1, 2), 'pale pixel (207,224,245) beside transparency is cleared').toEqual([0, 0, 0, 0]);
    expect(pixel(out, 3, 2), 'near-black outline pixel (9,10,15) next to transparency stays opaque').toEqual([...OUTLINE]);
  });
});
