import { describe, it, expect } from 'vitest';
import { fitToSize, cutSheet, buildBoySheet, type RgbaImage } from '../scripts/fitSprites';
import { PALETTE } from '../src/lib/palette';

// In-memory fixtures only: no files, no network.

const PALETTE_SET = new Set(PALETTE.map((hex) => hex.toLowerCase()));

function hexToRgb(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')
  ).toLowerCase();
}

/** Builds an RgbaImage from a row-major list of [r, g, b] pixels, all opaque. */
function imageFromRgb(width: number, height: number, pixels: [number, number, number][]): RgbaImage {
  if (pixels.length !== width * height) {
    throw new Error(`fixture expects ${width * height} pixels, got ${pixels.length}`);
  }
  const data = new Uint8Array(width * height * 4);
  pixels.forEach(([r, g, b], i) => {
    data[i * 4] = r;
    data[i * 4 + 1] = g;
    data[i * 4 + 2] = b;
    data[i * 4 + 3] = 255;
  });
  return { width, height, data };
}

function pixelAt(image: RgbaImage, x: number, y: number): [number, number, number, number] {
  const i = (y * image.width + x) * 4;
  return [image.data[i], image.data[i + 1], image.data[i + 2], image.data[i + 3]];
}

describe('fitToSize', () => {
  it('outputs exactly 16x16 RGBA (1024 bytes) for a 40x24 input', () => {
    // Given a 40x24 in-memory image
    const img = imageFromRgb(
      40,
      24,
      Array.from({ length: 40 * 24 }, () => hexToRgb(PALETTE[0])),
    );

    // When fitToSize scales it to 16x16
    const out = fitToSize(img, 16, 16);

    // Then width 16, height 16 and data holds 16*16*4 bytes
    expect(out.width).toBe(16);
    expect(out.height).toBe(16);
    expect(out.data.length).toBe(1024);
  });

  it('samples nearest-neighbour, giving 2x2 blocks per source pixel when scaling 2x2 to 4x4', () => {
    // Given a 2x2 image with four distinct PALETTE colours, top-left being the background
    const c = PALETTE.map(hexToRgb);
    // Top-left is the background (alpha 0 by the background rule), so the three
    // other blocks carry the colours checked below. Distinct PALETTE colours are used.
    const img = imageFromRgb(2, 2, [c[0], c[4], c[8], c[12]]);

    // When fitToSize scales it to 4x4
    const out = fitToSize(img, 4, 4);

    // Then the top-left 2x2 block is the background and is transparent
    for (let y = 0; y < 2; y++) {
      for (let x = 0; x < 2; x++) {
        expect(pixelAt(out, x, y)[3], `alpha at (${x},${y})`).toBe(0);
      }
    }
    // and each other 2x2 block holds exactly its source colour, opaque
    const blocks: [number, number][] = [
      [2, 0],
      [0, 2],
      [2, 2],
    ];
    const expectedColours = [c[4], c[8], c[12]];
    blocks.forEach(([bx, by], k) => {
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const [r, g, b, a] = pixelAt(out, bx + dx, by + dy);
          expect(a, `alpha at (${bx + dx},${by + dy})`).toBe(255);
          expect(rgbToHex(r, g, b), `colour at (${bx + dx},${by + dy})`).toBe(
            rgbToHex(...expectedColours[k]),
          );
        }
      }
    });
  });
});

describe('fitToSize alpha and palette tests', () => {
  it('makes background pixels (top-left colour #123456) alpha 0 and subject pixels alpha 255', () => {
    // Given a 2x2 image whose background is #123456 and whose subject is a PALETTE colour
    const bg: [number, number, number] = hexToRgb('#123456');
    const subject = hexToRgb(PALETTE[4]);
    const img = imageFromRgb(2, 2, [bg, subject, bg, subject]);

    // When fitToSize outputs 2x2
    const out = fitToSize(img, 2, 2);

    // Then the background pixels have alpha 0
    expect(pixelAt(out, 0, 0)[3], 'alpha at background (0,0)').toBe(0);
    expect(pixelAt(out, 0, 1)[3], 'alpha at background (0,1)').toBe(0);
    // and the subject pixels have alpha 255
    expect(pixelAt(out, 1, 0)[3], 'alpha at subject (1,0)').toBe(255);
    expect(pixelAt(out, 1, 1)[3], 'alpha at subject (1,1)').toBe(255);
  });

  it('snaps a pixel one RGB step off a PALETTE colour to that PALETTE colour', () => {
    // Given PALETTE[0] (#0b0a1e) with its red channel raised by one as the subject pixel,
    // and the top-left pixel as a background of a different colour
    const bg: [number, number, number] = hexToRgb('#123456');
    const exact = hexToRgb(PALETTE[0]);
    const offByOne: [number, number, number] = [exact[0] + 1, exact[1], exact[2]];
    const img = imageFromRgb(2, 1, [bg, offByOne]);

    // When fitToSize outputs 2x1
    const out = fitToSize(img, 2, 1);

    // Then the off-by-one subject becomes that PALETTE colour, opaque
    const [r, g, b, a] = pixelAt(out, 1, 0);
    expect(a).toBe(255);
    expect(rgbToHex(r, g, b)).toBe(PALETTE[0].toLowerCase());
  });

  it('leaves a pixel already in PALETTE unchanged', () => {
    // Given a subject pixel exactly equal to a PALETTE colour
    const bg: [number, number, number] = hexToRgb('#123456');
    const exactHex = PALETTE[10];
    const img = imageFromRgb(2, 1, [bg, hexToRgb(exactHex)]);

    // When fitToSize outputs 2x1
    const out = fitToSize(img, 2, 1);

    // Then the pixel keeps exactly that colour and stays opaque
    const [r, g, b, a] = pixelAt(out, 1, 0);
    expect(a).toBe(255);
    expect(rgbToHex(r, g, b)).toBe(exactHex.toLowerCase());
  });

  it('outputs only PALETTE colours for every opaque pixel', () => {
    // Given a 4x4 image with a background corner and off-palette subject colours
    const bg: [number, number, number] = hexToRgb('#123456');
    const pixels: [number, number, number][] = [];
    for (let i = 0; i < 16; i++) {
      pixels.push(i === 0 ? bg : [(i * 37) % 256, (i * 91) % 256, (i * 53) % 256]);
    }
    const img = imageFromRgb(4, 4, pixels);

    // When fitToSize outputs 16x16
    const out = fitToSize(img, 16, 16);

    // Then every opaque output pixel is a colour of PALETTE (imported from src/lib/palette)
    let opaque = 0;
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const [r, g, b, a] = pixelAt(out, x, y);
        if (a === 255) {
          opaque++;
          expect(PALETTE_SET.has(rgbToHex(r, g, b)), `colour at (${x},${y}) in PALETTE`).toBe(true);
        } else {
          expect(a, `alpha at (${x},${y})`).toBe(0);
        }
      }
    }
    expect(opaque).toBeGreaterThan(0);
  });
});

/** Builds a 416x48 in-memory sheet where cell i has red channel = i + 1 at every pixel (alpha 255). */
function cellIndexSheet(): RgbaImage {
  const width = 416;
  const height = 48;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = Math.floor(x / 32);
      const o = (y * width + x) * 4;
      data[o] = cell + 1;
      data[o + 1] = 0;
      data[o + 2] = 0;
      data[o + 3] = 255;
    }
  }
  return { width, height, data };
}

describe('cutSheet', () => {
  it('returns 13 frames of 32x48 in left-to-right order', () => {
    // Given a 416x48 sheet where cell i has red channel i + 1 at every pixel
    const sheet = cellIndexSheet();

    // When cutSheet slices it into 32x48 cells
    const frames = cutSheet(sheet, 32, 48);

    // Then there are 13 frames, each 32x48
    expect(frames.length).toBe(13);
    frames.forEach((f, i) => {
      expect(f.width, `frame ${i} width`).toBe(32);
      expect(f.height, `frame ${i} height`).toBe(48);
      expect(f.data.length, `frame ${i} byte length`).toBe(32 * 48 * 4);
    });
  });

  it('keeps frame i in index order: every pixel of frame i has red equal to i + 1', () => {
    // Given a 416x48 sheet where cell i has red channel i + 1
    const sheet = cellIndexSheet();

    // When cutSheet slices it
    const frames = cutSheet(sheet, 32, 48);

    // Then frame i carries red = i + 1 at every pixel (idle 0-1, walk-right 2-5, walk-left 6-9, interact 10-12)
    frames.forEach((f, i) => {
      for (let p = 0; p < 32 * 48; p++) {
        expect(f.data[p * 4], `frame ${i} red at pixel ${p}`).toBe(i + 1);
      }
    });
  });

  it('throws an error whose message names the 100x48 size for a 100x48 sheet', () => {
    // Given a 100x48 sheet, which is not a 13-cell 32x48 grid
    const sheet: RgbaImage = { width: 100, height: 48, data: new Uint8Array(100 * 48 * 4) };

    // When cutSheet is called with 32x48 cells
    // Then it throws an Error whose message matches /100x48/
    expect(() => cutSheet(sheet, 32, 48)).toThrow(/100x48/);
  });
});

describe('buildBoySheet', () => {
  it('round-trips cutSheet output into a 416x48 sheet with 32x48 frames and identical data', () => {
    // Given a 416x48 sheet, cut into 13 frames
    const sheet = cellIndexSheet();
    const frames = cutSheet(sheet, 32, 48);

    // When buildBoySheet repacks the frames
    const out = buildBoySheet(frames);

    // Then the sheet is 416x48 with frameWidth 32 and frameHeight 48
    expect(out.sheet.width).toBe(416);
    expect(out.sheet.height).toBe(48);
    expect(out.frameWidth).toBe(32);
    expect(out.frameHeight).toBe(48);
    // and its data equals the input sheet
    expect(out.sheet.data).toEqual(sheet.data);
  });

  it('throws when given 12 frames instead of 13', () => {
    // Given only 12 frames of 32x48
    const frames: RgbaImage[] = Array.from({ length: 12 }, () => ({
      width: 32,
      height: 48,
      data: new Uint8Array(32 * 48 * 4),
    }));

    // When buildBoySheet is called
    // Then it throws
    expect(() => buildBoySheet(frames)).toThrow();
  });
});
