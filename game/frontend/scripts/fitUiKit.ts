// Fits one generated UI kit picture to its exact spec size.
// The source must already be the spec size: it is never resized. Opaque pixels are
// snapped to the nearest palette colour; the four corner pixels are cleared to alpha 0.

import { encodePng } from '../src/lib/pngEncode';
import { PALETTE } from '../src/lib/palette';
import type { KitSpec } from '../src/ui-kit/uiKitSpec';

export interface RgbaPicture {
  width: number;
  height: number;
  data: Uint8Array;
}

function parseHex(hex: string): [number, number, number] {
  const h = hex.startsWith('#') ? hex.slice(1) : hex;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

const PALETTE_RGB: Array<{ hex: string; r: number; g: number; b: number }> = PALETTE.map((hex) => {
  const [r, g, b] = parseHex(hex);
  return { hex, r, g, b };
});

/** Returns the palette colour (hex string) with the smallest squared RGB distance. */
export function nearestPaletteColour(r: number, g: number, b: number): string {
  let best = PALETTE_RGB[0]!;
  let bestDist = Infinity;
  for (const c of PALETTE_RGB) {
    const dr = r - c.r;
    const dg = g - c.g;
    const db = b - c.b;
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      best = c;
    }
  }
  return best.hex;
}

export function fitUiKit(input: RgbaPicture, spec: KitSpec): Uint8Array {
  if (input.width !== spec.width || input.height !== spec.height) {
    throw new Error(
      `${spec.name}: size mismatch, expected ${spec.width}x${spec.height}, got ${input.width}x${input.height}`,
    );
  }
  const { width, height } = spec;
  const data = new Uint8ClampedArray(input.data);

  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    if (data[o + 3]! > 0) {
      const hex = nearestPaletteColour(data[o]!, data[o + 1]!, data[o + 2]!);
      const [nr, ng, nb] = parseHex(hex);
      data[o] = nr;
      data[o + 1] = ng;
      data[o + 2] = nb;
      // alpha kept as-is
    }
  }

  const clear = (x: number, y: number) => {
    data[(y * width + x) * 4 + 3] = 0;
  };
  clear(0, 0);
  clear(width - 1, 0);
  clear(0, height - 1);
  clear(width - 1, height - 1);

  return encodePng({ width, height, data });
}
