// Scenario: walk-right frames use the side body and side cap, with alternating legs (REQ-272, UNIT-561).
import { describe, expect, it } from 'vitest';
import { BOY_LEG_ROWS } from '../src/art/boy';
import { walkLeftFrame, walkRightFrame } from '../src/art/boyWalk';
import { CAP_COLOR, LOGO_INDIGO, LOGO_ORANGE, LOGO_VIOLET } from '../src/art/boyCap';
import { PALETTE } from '../src/lib/palette';
import { TRANSPARENT_INDEX } from '../src/lib/gridToRgba';

type Grid = number[][];
type Phase = 0 | 1 | 2 | 3;

// Hex colour (lower case) of an opaque palette index; transparent cells (index 0) have no colour.
function hexAt(grid: Grid, x: number, y: number): string | null {
  const v = grid[y][x];
  return v === TRANSPARENT_INDEX ? null : PALETTE[v].toLowerCase();
}

function serialiseRows(grid: Grid, rows: readonly number[]): string {
  return JSON.stringify(rows.map((y) => grid[y]));
}

describe('walkRightFrame side cap logo colours (REQ-272, UNIT-561)', () => {
  it('walkRightFrame has side cap logo colours', () => {
    // Given walk-right frames 0 to 3 drawn from the side body and side cap,
    const wanted = [LOGO_INDIGO, LOGO_VIOLET, LOGO_ORANGE, CAP_COLOR].map((c) => c.toLowerCase());
    const logoHexes = new Set([LOGO_INDIGO, LOGO_VIOLET, LOGO_ORANGE].map((c) => c.toLowerCase()));

    for (const phase of [0, 1, 2, 3] as Phase[]) {
      const grid = walkRightFrame(phase) as Grid;

      // When I read the cap rows 2..8 and collect the logo cells,
      const seen = new Set<string>();
      const logo: { x: number; y: number }[] = [];
      for (let y = 2; y <= 8; y++) {
        for (let x = 0; x < grid[y].length; x++) {
          const hex = hexAt(grid, x, y);
          if (hex === null) continue;
          seen.add(hex);
          if (logoHexes.has(hex)) logo.push({ x, y });
        }
      }

      // Then all four colours appear in the cap rows,
      for (const hex of wanted) {
        expect(seen.has(hex), `walk-right frame ${phase} rows 2..8 must contain ${hex}`).toBe(true);
      }

      // and the logo bounding box is at least 6 px wide and 3 px tall.
      expect(logo.length, `walk-right frame ${phase} must have logo pixels`).toBeGreaterThan(0);
      const xs = logo.map((p) => p.x);
      const ys = logo.map((p) => p.y);
      const width = Math.max(...xs) - Math.min(...xs) + 1;
      const height = Math.max(...ys) - Math.min(...ys) + 1;
      expect(width, `walk-right frame ${phase} logo width`).toBeGreaterThanOrEqual(6);
      expect(height, `walk-right frame ${phase} logo height`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('walk legs alternate (REQ-272, UNIT-561)', () => {
  it('legs alternate', () => {
    // Given the leg rows (BOY_LEG_ROWS) of walk-right frames 0 to 3,
    const right = ([0, 1, 2, 3] as Phase[]).map((p) => serialiseRows(walkRightFrame(p) as Grid, BOY_LEG_ROWS));

    // Then frame 0 differs from frame 2, frame 1 from frame 3, and frame 0 from frame 1.
    expect(right[0], 'walk-right leg rows: frame 0 vs frame 2').not.toBe(right[2]);
    expect(right[1], 'walk-right leg rows: frame 1 vs frame 3').not.toBe(right[3]);
    expect(right[0], 'walk-right leg rows: frame 0 vs frame 1').not.toBe(right[1]);

    // And the same holds for the walk-left frames.
    const left = ([0, 1, 2, 3] as Phase[]).map((p) => serialiseRows(walkLeftFrame(p) as Grid, BOY_LEG_ROWS));
    expect(left[0], 'walk-left leg rows: frame 0 vs frame 2').not.toBe(left[2]);
    expect(left[1], 'walk-left leg rows: frame 1 vs frame 3').not.toBe(left[3]);
    expect(left[0], 'walk-left leg rows: frame 0 vs frame 1').not.toBe(left[1]);
  });
});
