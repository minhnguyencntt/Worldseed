import { describe, it, expect } from 'vitest';
import { fitRoomObject, type RgbaImage } from '../scripts/fitSprites';
import { PALETTE } from '../src/lib/palette';

const palette = new Set(PALETTE.map((h) => h.toLowerCase()));
const hex = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

describe('fitRoomObject', () => {
  it('fitRoomObject resizes to exact size, clears background and snaps to PALETTE', () => {
    // Given a 64x64 image with an off-palette opaque background and an off-palette centre block
    const size = 64;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const centre = x >= 20 && x < 44 && y >= 20 && y < 44;
        const [r, g, b] = centre ? [201, 77, 133] : [12, 250, 33];
        data.set([r, g, b, 255], i);
      }
    }
    const image: RgbaImage = { width: size, height: size, data };

    // When fitted to 32x40
    const out = fitRoomObject(image, 32, 40);

    // Then size is exact, corners are transparent and opaque pixels are all palette colours
    expect(out.width).toBe(32);
    expect(out.height).toBe(40);
    const alpha = (x: number, y: number) => out.data[(y * out.width + x) * 4 + 3];
    for (const [x, y] of [[0, 0], [31, 0], [0, 39], [31, 39]]) expect(alpha(x, y)).toBe(0);
    let opaque = 0;
    for (let i = 0; i < out.data.length; i += 4) {
      if (out.data[i + 3] === 0) continue;
      opaque++;
      expect(palette.has(hex(out.data[i], out.data[i + 1], out.data[i + 2]))).toBe(true);
    }
    expect(opaque).toBeGreaterThan(0);
  });
});
