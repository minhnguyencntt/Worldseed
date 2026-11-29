// Fits one generated UI kit picture to its exact spec size.
// The source must already be the spec size: it is never resized. The background is made
// transparent (the colour of the top-left pixel) and the result is returned as PNG bytes.

import { encodePng } from '../src/lib/pngEncode';
import type { KitSpec } from '../src/ui-kit/uiKitSpec';

export interface RgbaPicture {
  width: number;
  height: number;
  data: Uint8Array;
}

export function fitUiKit(input: RgbaPicture, spec: KitSpec): Uint8Array {
  if (input.width !== spec.width || input.height !== spec.height) {
    throw new Error(
      `${spec.name}: size mismatch, expected ${spec.width}x${spec.height}, got ${input.width}x${input.height}`,
    );
  }
  const { width, height } = spec;
  const data = new Uint8ClampedArray(input.data);
  const bgR = input.data[0];
  const bgG = input.data[1];
  const bgB = input.data[2];
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    if (data[o] === bgR && data[o + 1] === bgG && data[o + 2] === bgB) {
      data[o + 3] = 0;
    }
  }
  return encodePng({ width, height, data });
}
