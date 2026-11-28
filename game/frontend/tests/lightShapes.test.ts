import { describe, expect, it } from 'vitest';
import {
  LIGHT_ALPHA_STEPS,
  ambientTintGrid,
  doorLightGrid,
  glowGrid,
  lightShapeGrid,
  shaftGrid,
  vignetteGrid,
  type AlphaGrid,
  type LightKind,
} from '../src/art/lightShapes';

const SIZE = 48;

const builders: Array<[string, (w: number, h: number) => AlphaGrid]> = [
  ['glowGrid', glowGrid],
  ['shaftGrid', shaftGrid],
  ['doorLightGrid', doorLightGrid],
];

function cornerAlphas(grid: AlphaGrid): number[] {
  const { width, height, alpha } = grid;
  return [
    alpha[0][0],
    alpha[0][width - 1],
    alpha[height - 1][0],
    alpha[height - 1][width - 1],
  ];
}

describe('glow, shaft, door light', () => {
  for (const [name, build] of builders) {
    describe(name, () => {
      const grid = build(SIZE, SIZE);

      it('has alpha 0 at all four corners', () => {
        expect(cornerAlphas(grid)).toEqual([0, 0, 0, 0]);
      });

      it('uses at least three distinct alpha values, all from LIGHT_ALPHA_STEPS', () => {
        const values = new Set<number>();
        for (const row of grid.alpha) for (const a of row) values.add(a);
        const steps = new Set<number>(LIGHT_ALPHA_STEPS);
        expect(values.size).toBeGreaterThanOrEqual(3);
        for (const v of values) {
          expect(steps.has(v), `${name} produced alpha ${v} outside LIGHT_ALPHA_STEPS`).toBe(true);
        }
      });

      it('keeps peak alpha at most 127', () => {
        let max = -Infinity;
        for (const row of grid.alpha) for (const a of row) max = Math.max(max, a);
        expect(max).toBeLessThanOrEqual(127);
      });

      it('has a dithered edge: an alpha 0 pixel next to a pixel with alpha above 0', () => {
        const { width, height, alpha } = grid;
        let found = false;
        for (let y = 0; y < height && !found; y++) {
          for (let x = 0; x < width && !found; x++) {
            if (alpha[y][x] !== 0) continue;
            const right = x + 1 < width ? alpha[y][x + 1] : 0;
            const below = y + 1 < height ? alpha[y + 1][x] : 0;
            if (right > 0 || below > 0) found = true;
          }
        }
        expect(found, `${name} has no alpha 0 pixel beside a non-zero pixel`).toBe(true);
      });
    });
  }
});

describe('deterministic output', () => {
  for (const [name, build] of builders) {
    it(`is deterministic for ${name}: two calls give identical alpha arrays`, () => {
      const first = build(SIZE, SIZE);
      const second = build(SIZE, SIZE);
      expect(first.alpha).toEqual(second.alpha);
    });
  }
});

describe('ambient tint and vignette', () => {
  const stepSet = new Set<number>(LIGHT_ALPHA_STEPS);

  function distinctValues(grid: AlphaGrid): Set<number> {
    const values = new Set<number>();
    for (const row of grid.alpha) for (const a of row) values.add(a);
    return values;
  }

  it('vignetteGrid: all four corner alphas equal the grid maximum', () => {
    const grid = vignetteGrid(SIZE, SIZE);
    let max = -Infinity;
    for (const row of grid.alpha) for (const a of row) max = Math.max(max, a);
    expect(cornerAlphas(grid)).toEqual([max, max, max, max]);
  });

  it('vignetteGrid: the centre pixel at (24,24) has alpha 0', () => {
    const grid = vignetteGrid(SIZE, SIZE);
    expect(grid.alpha[24][24]).toBe(0);
  });

  it('vignetteGrid: uses at least three distinct alpha values, all from LIGHT_ALPHA_STEPS', () => {
    const values = distinctValues(vignetteGrid(SIZE, SIZE));
    expect(values.size).toBeGreaterThanOrEqual(3);
    for (const v of values) {
      expect(stepSet.has(v), `vignette produced alpha ${v} outside LIGHT_ALPHA_STEPS`).toBe(true);
    }
  });

  it('ambientTintGrid: uses at least three distinct alpha values, all from LIGHT_ALPHA_STEPS', () => {
    const values = distinctValues(ambientTintGrid(SIZE, SIZE));
    expect(values.size).toBeGreaterThanOrEqual(3);
    for (const v of values) {
      expect(stepSet.has(v), `ambientTint produced alpha ${v} outside LIGHT_ALPHA_STEPS`).toBe(true);
    }
  });
});

describe('lightShapeGrid matches builders and is deterministic', () => {
  const dedicated: Array<[LightKind, (w: number, h: number) => AlphaGrid]> = [
    ['glow', glowGrid],
    ['shaft', shaftGrid],
    ['doorLight', doorLightGrid],
    ['ambientTint', ambientTintGrid],
    ['vignette', vignetteGrid],
  ];

  for (const [kind, build] of dedicated) {
    it(`lightShapeGrid('${kind}') equals the dedicated builder and repeats identically`, () => {
      const viaKind = lightShapeGrid(kind, SIZE, SIZE);
      expect(viaKind).toEqual(build(SIZE, SIZE));
      expect(lightShapeGrid(kind, SIZE, SIZE)).toEqual(viaKind);
    });
  }
});
