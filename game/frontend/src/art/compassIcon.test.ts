import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { inflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { COMPASS_ITEM } from '../room/items';

// Contract: the compass item's icon ('compass') is found the same way as every other item icon:
// the Backpack looks for a file named <icon>.webp or <icon>.png in src/art/items. That file is a
// real, small, transparent PNG, and it has a compass.prompt.txt beside it.

const here = path.dirname(fileURLToPath(import.meta.url));
const ITEMS_DIR = path.join(here, 'items');
const MAX_BYTES = 300 * 1024;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** The same lookup the Backpack uses for item icons: a file in the item art folder whose name is the icon. */
function itemIconFiles(icon: string): string[] {
  return fs
    .readdirSync(ITEMS_DIR)
    .filter((name) => /\.(webp|png)$/.test(name) && name.replace(/\.(webp|png)$/, '') === icon);
}

interface DecodedPng {
  width: number;
  height: number;
  colorType: number;
  bitDepth: number;
  /** RGBA bytes, four per pixel, row by row. Only set for 8-bit RGBA images. */
  rgba: Buffer;
}

/** Reads the chunks of a PNG and un-filters its pixels (8-bit RGBA, non-interlaced). */
function decodePng(file: Buffer): DecodedPng {
  expect(file.subarray(0, 8).equals(PNG_SIGNATURE), 'starts with the PNG signature').toBe(true);
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = -1;
  let interlace = -1;
  const idat: Buffer[] = [];
  while (offset < file.length) {
    const length = file.readUInt32BE(offset);
    const type = file.subarray(offset + 4, offset + 8).toString('latin1');
    const data = file.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  const bpp = colorType === 6 ? 4 : 0;
  if (bitDepth !== 8 || colorType !== 6 || interlace !== 0) {
    return { width, height, colorType, bitDepth, rgba: Buffer.alloc(0) };
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const v = raw[src + x];
      const left = x >= bpp ? out[y * stride + x - bpp] : 0;
      const up = y > 0 ? out[(y - 1) * stride + x] : 0;
      const upLeft = y > 0 && x >= bpp ? out[(y - 1) * stride + x - bpp] : 0;
      let predicted = 0;
      if (filter === 1) predicted = left;
      else if (filter === 2) predicted = up;
      else if (filter === 3) predicted = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        predicted = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      }
      out[y * stride + x] = (v + predicted) & 0xff;
    }
  }
  return { width, height, colorType, bitDepth, rgba: out };
}

const icon = COMPASS_ITEM.icon;
const iconFile = itemIconFiles(icon)[0] ?? `${icon}.png`;

describe('compass item icon', () => {
  it('the compass item looks up an icon file that the Backpack can find', () => {
    expect(icon).toBe('compass');
    expect(itemIconFiles(icon)).toEqual(['compass.png']);
  });

  it('is a real PNG file under 300 KB', () => {
    const file = fs.readFileSync(path.join(ITEMS_DIR, iconFile));
    expect(file.length).toBeGreaterThan(0);
    expect(file.length).toBeLessThan(MAX_BYTES);
    expect(file.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
  });

  it('is the same size and format as the other item icons: 48 x 48, RGBA', () => {
    const decoded = decodePng(fs.readFileSync(path.join(ITEMS_DIR, iconFile)));
    expect(decoded.width).toBe(48);
    expect(decoded.height).toBe(48);
    expect(decoded.colorType).toBe(6);
    expect(decoded.bitDepth).toBe(8);
  });

  it('is transparent: its corners are see-through and it still has drawn pixels', () => {
    const { width, height, rgba } = decodePng(fs.readFileSync(path.join(ITEMS_DIR, iconFile)));
    const alphaAt = (x: number, y: number) => rgba[(y * width + x) * 4 + 3];
    const corners = [
      alphaAt(0, 0),
      alphaAt(width - 1, 0),
      alphaAt(0, height - 1),
      alphaAt(width - 1, height - 1),
    ];
    expect(corners).toEqual([0, 0, 0, 0]);
    const alphas = Array.from({ length: width * height }, (_, i) => rgba[i * 4 + 3]);
    expect(alphas.some((a) => a === 0)).toBe(true);
    expect(alphas.some((a) => a > 0)).toBe(true);
  });

  it('has a compass.prompt.txt beside the icon that says it is a placeholder', () => {
    const promptFile = path.join(ITEMS_DIR, `${icon}.prompt.txt`);
    expect(fs.existsSync(promptFile)).toBe(true);
    const text = fs.readFileSync(promptFile, 'utf8');
    expect(text.trim().length).toBeGreaterThan(0);
    expect(text.toLowerCase()).toContain('placeholder');
  });
});
