export const ROOM_FRAME_BORDER_PX = 4;

export const ROOM_W = 480;
export const ROOM_H = 270;
export const BOY_W = 32;
export const BOY_H = 48;
export const OBJECT_SCALE = 1;

export const ROOM_BACKGROUND_SIZE = { width: 480, height: 270 };

export const ROOM_OBJECT_SIZES: Record<string, { width: number; height: number }> = {
  'objects/bed': { width: 96, height: 52 },
  'objects/desk': { width: 80, height: 44 },
  'objects/computer': { width: 24, height: 22 },
  'objects/lamp': { width: 12, height: 24 },
  'objects/bookshelf': { width: 40, height: 72 },
  'objects/window': { width: 48, height: 40 },
  'objects/poster': { width: 32, height: 44 },
  'objects/plant': { width: 28, height: 44 },
  'objects/rug': { width: 120, height: 40 },
  'objects/door': { width: 36, height: 68 },
  'objects/secret-door': { width: 32, height: 64 },
  'objects/toy-chest': { width: 48, height: 32 },
  'objects/wardrobe': { width: 48, height: 80 },
  'objects/nightstand': { width: 32, height: 40 },
  'objects/backpack': { width: 24, height: 28 },
};

export const hasSpriteSize = (asset: string): boolean => Object.prototype.hasOwnProperty.call(ROOM_OBJECT_SIZES, asset);

/** Axis-aligned box in room space (sprite / interaction bounds). */
export type Box = { x: number; y: number; width: number; height: number };

/** Drawn sprite rect when origin point o sits at position p. */
export function spriteBounds(
  p: { x: number; y: number },
  o: { x: number; y: number },
  scale: number,
  s: { width: number; height: number },
): Box {
  const w = s.width * scale;
  const h = s.height * scale;
  return { x: p.x - o.x * w, y: p.y - o.y * h, width: w, height: h };
}

/** Bottom edge of a box — used as rendered depth for room objects. */
export const baseY = (b: Box): number => b.y + b.height;

/** Boy feet y in room space (origin at feet). Matches bedroom character position.y. */
export const BOY_FEET_Y = 240;

/** Top of the floor band (room y). Object base y values must stay within [FLOOR_TOP_Y, FLOOR_BOTTOM_Y]. */
export const FLOOR_TOP_Y = 140;

/** Bottom of the floor band (room y). Object base y values must stay within [FLOOR_TOP_Y, FLOOR_BOTTOM_Y]. */
export const FLOOR_BOTTOM_Y = 264;

export const HIT_MIN = 44;
export const HIT_GAP = 8;
export type HitInput = { id: string; rect: Box; priority: number };

const gapBetween = (a: Box, b: Box): number =>
  Math.max(a.x - (b.x + b.width), b.x - (a.x + a.width), a.y - (b.y + b.height), b.y - (a.y + a.height));

/** One tap box per object, at least HIT_MIN square, HIT_GAP apart, inside the canvas. Lower priority value is placed first. */
export function resolveHitBoxes(inputs: HitInput[], canvas: { width: number; height: number }, opts: { nudge?: boolean } = {}): Record<string, Box> {
  const isNatural = (i: HitInput) => i.rect.width >= HIT_MIN && i.rect.height >= HIT_MIN;
  const sorted = [...inputs].sort((a, b) => Number(isNatural(b)) - Number(isNatural(a)) || a.priority - b.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const placed: Box[] = [];
  const out: Record<string, Box> = {};
  const clampN = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
  const free = (b: Box) => placed.every((p) => gapBetween(b, p) >= HIT_GAP);
  for (const input of sorted) {
    const width = Math.min(Math.max(HIT_MIN, input.rect.width), canvas.width);
    const height = Math.min(Math.max(HIT_MIN, input.rect.height), canvas.height);
    const maxX = canvas.width - width;
    const maxY = canvas.height - height;
    const ideal: Box = {
      x: clampN(input.rect.x + input.rect.width / 2 - width / 2, 0, maxX),
      y: clampN(input.rect.y + input.rect.height / 2 - height / 2, 0, maxY),
      width,
      height,
    };
    let chosen = ideal;
    if (opts.nudge && !isNatural(input) && !free(ideal)) {
      const offsets: Array<[number, number]> = [];
      for (let x = 0; x <= maxX; x += 2) for (let y = 0; y <= maxY; y += 2) offsets.push([x, y]);
      offsets.sort((a, b) => {
        const da = (a[0] - ideal.x) ** 2 + (a[1] - ideal.y) ** 2;
        const db = (b[0] - ideal.x) ** 2 + (b[1] - ideal.y) ** 2;
        return da - db || a[0] - b[0] || a[1] - b[1];
      });
      for (const [x, y] of offsets) {
        const cand = { x, y, width, height };
        if (free(cand)) { chosen = cand; break; }
      }
    }
    placed.push(chosen);
    out[input.id] = chosen;
  }
  return out;
}
