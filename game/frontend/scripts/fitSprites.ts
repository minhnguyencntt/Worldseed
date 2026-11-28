import { PALETTE } from '../src/lib/palette';
import { encodePng, readPngSize } from '../src/lib/pngEncode';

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

const PALETTE_RGB: readonly Rgb[] = PALETTE.map(hexToRgb);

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

/** Nearest-neighbour resize, background (top-left) → alpha 0, others snap to PALETTE. */
export function fitToSize(image: RgbaImage, w: number, h: number): RgbaImage {
  const bgR = image.data[0];
  const bgG = image.data[1];
  const bgB = image.data[2];
  const out = new Uint8Array(w * h * 4);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = Math.floor((x * image.width) / w);
      const sy = Math.floor((y * image.height) / h);
      const si = (sy * image.width + sx) * 4;
      const r = image.data[si];
      const g = image.data[si + 1];
      const b = image.data[si + 2];
      const oi = (y * w + x) * 4;

      if (r === bgR && g === bgG && b === bgB) {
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
