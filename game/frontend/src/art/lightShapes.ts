export const LIGHT_ALPHA_STEPS = [0, 32, 64, 96, 127] as const;

export type AlphaGrid = {
  width: number;
  height: number;
  alpha: number[][];
};

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

export function bayerThreshold(x: number, y: number): number {
  return BAYER[y % 4][x % 4] / 16;
}

export function quantizeAlpha(t: number, x: number, y: number): number {
  const n = LIGHT_ALPHA_STEPS.length - 1;
  const i = Math.floor(Math.min(1, Math.max(0, t)) * n + bayerThreshold(x, y));
  return LIGHT_ALPHA_STEPS[Math.min(n, i)];
}

function buildGrid(
  width: number,
  height: number,
  tAt: (x: number, y: number) => number,
): AlphaGrid {
  const alpha: number[][] = [];
  for (let y = 0; y < height; y++) {
    const row: number[] = [];
    for (let x = 0; x < width; x++) {
      const t = tAt(x, y);
      row.push(quantizeAlpha(t, x, y));
    }
    alpha.push(row);
  }
  return { width, height, alpha };
}

/** Radial falloff from centre; corners transparent. */
export function glowGrid(width: number, height: number): AlphaGrid {
  const w = width;
  const h = height;
  const radius = Math.min(w, h) / 2;
  return buildGrid(w, h, (x, y) => {
    const d = Math.hypot(x - (w - 1) / 2, y - (h - 1) / 2);
    const t = 1 - d / radius;
    return t < 0 ? 0 : t;
  });
}

/** Diagonal band from top-left toward bottom-right; corners transparent. */
export function shaftGrid(width: number, height: number): AlphaGrid {
  const hw = width * 0.2;
  return buildGrid(width, height, (x, y) => {
    const cx = width * 0.3 + y * ((width * 0.4) / height);
    const t = (1 - Math.abs(x - cx) / hw) * (1 - 0.5 * (y / height));
    return t < 0 ? 0 : t;
  });
}

/** Horizontal + vertical falloff from top centre; edge columns transparent. */
export function doorLightGrid(width: number, height: number): AlphaGrid {
  const mid = (width - 1) / 2;
  return buildGrid(width, height, (x, y) => {
    const horizontal = Math.max(0, 1 - Math.abs(x - mid) / mid);
    const vertical = 1 - y / height;
    return horizontal * vertical;
  });
}
