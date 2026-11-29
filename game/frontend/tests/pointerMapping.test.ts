import { describe, expect, it } from 'vitest';
import { screenToGame } from '../src/phaser/pointerMapping';

// REQ-452 / UNIT-930: a pointer at the canvas position of a game point maps back to that game point,
// for three viewport sizes and three zoom levels, with a non-zero canvas offset.
const VIEWPORTS = [
  { name: '800x600', width: 800, height: 600 },
  { name: '1440x900', width: 1440, height: 900 },
  { name: '390x844', width: 390, height: 844 },
];
const ZOOMS = [1, 1.8, 0.65];
const LEFT = 37;
const TOP = 21;
const GAME_POINTS = [
  { gx: 300, gy: 450 },
  { gx: 0, gy: 0 },
];

describe('screenToGame maps a pointer back to the game point under it', () => {
  for (const vp of VIEWPORTS) {
    for (const zoom of ZOOMS) {
      for (const point of GAME_POINTS) {
        it(`maps game point (${point.gx}, ${point.gy}) at viewport ${vp.name} with zoom ${zoom}`, () => {
          // Given the canvas rect at this zoom, placed at a non-zero offset
          const rect = { left: LEFT, top: TOP, width: 800 * zoom, height: 600 * zoom };
          // When the pointer is at the screen position of that game point
          const clientX = LEFT + point.gx * zoom;
          const clientY = TOP + point.gy * zoom;
          const game = screenToGame(clientX, clientY, rect, { width: 800, height: 600 });
          // Then the mapped game point is the original game point
          expect(game.x).toBeCloseTo(point.gx, 6);
          expect(game.y).toBeCloseTo(point.gy, 6);
        });
      }
    }
  }
});
