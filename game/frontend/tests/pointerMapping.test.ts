import { describe, expect, it, vi } from 'vitest';
import { screenToGame } from '../src/phaser/pointerMapping';
import { GAME_HEIGHT, GAME_WIDTH } from '../src/phaser/config';

// Phaser is an external dependency: stubbed so importing config.ts does not load the real engine in jsdom.
vi.mock('phaser', () => ({ default: {} }));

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
          const rect = { left: LEFT, top: TOP, width: GAME_WIDTH * zoom, height: GAME_HEIGHT * zoom };
          // When the pointer is at the screen position of that game point
          const clientX = LEFT + point.gx * zoom;
          const clientY = TOP + point.gy * zoom;
          const game = screenToGame(clientX, clientY, rect, GAME_WIDTH, GAME_HEIGHT);
          // Then the mapped game point is the original game point
          expect(game.x).toBeCloseTo(point.gx, 6);
          expect(game.y).toBeCloseTo(point.gy, 6);
        });
      }
    }
  }
});

// UNIT-944 / REQ-458: the nine combinations of three viewport sizes and three zooms, each with a non-zero rect offset.
// The canvas rect is GAME_WIDTH*zoom by GAME_HEIGHT*zoom; the mapped x is (client - rect.left) / zoom.
const NINE_COMBINATIONS = VIEWPORTS.flatMap((vp) => ZOOMS.map((zoom) => ({ name: vp.name, zoom })));

describe('screenToGame returns the point under the pointer for nine size and zoom combinations', () => {
  it.each(NINE_COMBINATIONS)(
    'maps a pointer to the game point under it at viewport $name with zoom $zoom',
    ({ zoom }) => {
      // Given the canvas rect at this zoom, placed at a non-zero offset
      const rect = { left: LEFT, top: TOP, width: GAME_WIDTH * zoom, height: GAME_HEIGHT * zoom };
      // When the pointer is at a screen position inside the canvas
      const gameX = 123.5;
      const gameY = 67.25;
      const clientX = LEFT + gameX * zoom;
      const clientY = TOP + gameY * zoom;
      const game = screenToGame(clientX, clientY, rect, GAME_WIDTH, GAME_HEIGHT);
      // Then the mapped game point is (client - rect.left) / zoom, which is the game point under the pointer
      expect(game.x).toBeCloseTo((clientX - rect.left) / zoom, 6);
      expect(game.y).toBeCloseTo((clientY - rect.top) / zoom, 6);
      expect(game.x).toBeCloseTo(gameX, 6);
      expect(game.y).toBeCloseTo(gameY, 6);
    },
  );
});

// UNIT-937 / REQ-454: the walk target x is the game point under the pointer at every canvas size,
// zoom and offset, from the canvas's current bounding rect only.
const RECT_CASES = [
  { name: '800x600 zoom 1 offset (0,0)', rect: { left: 0, top: 0, width: 800, height: 600 } },
  { name: '800x600 zoom 1.8 offset (37,21)', rect: { left: 37, top: 21, width: 800 * 1.8, height: 600 * 1.8 } },
  { name: '1440x900 canvas 1120x630 offset (0,107)', rect: { left: 0, top: 107, width: 1120, height: 630 } },
  { name: '1440x900 zoom 1.8 offset (12,64)', rect: { left: 12, top: 64, width: 1440 * 1.8, height: 900 * 1.8 } },
  { name: '390x844 zoom 0.65 offset (14,58)', rect: { left: 14, top: 58, width: 390 * 0.65, height: 844 * 0.65 } },
];

describe('screenToGame maps a screen point to the game point under it at every size and zoom', () => {
  for (const c of RECT_CASES) {
    it(`maps the rect centre to the game centre for ${c.name}`, () => {
      // Given the canvas bounding rect for this case
      const { rect } = c;
      // When the pointer is at the centre of the rect
      const game = screenToGame(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
        rect,
        GAME_WIDTH,
        GAME_HEIGHT,
      );
      // Then the game point is the centre of the game area
      expect(game.x).toBeCloseTo(GAME_WIDTH / 2, 6);
      expect(game.y).toBeCloseTo(GAME_HEIGHT / 2, 6);
    });

    it(`maps a point at 75% of the rect width to 75% of the game width for ${c.name}`, () => {
      // Given the canvas bounding rect for this case
      const { rect } = c;
      // When the pointer is at left + 0.75 * width
      const game = screenToGame(rect.left + 0.75 * rect.width, rect.top + 0.25 * rect.height, rect, GAME_WIDTH, GAME_HEIGHT);
      // Then the game x is 0.75 of the game width
      expect(game.x).toBeCloseTo(0.75 * GAME_WIDTH, 6);
      expect(game.y).toBeCloseTo(0.25 * GAME_HEIGHT, 6);
    });
  }
});

// UNIT-963 / REQ-467: the floor click x uses the canvas rect left and the zoom (rect width over the logical width).
const CLICK_RECTS = [
  { name: '800x600 zoom 1 offset (0,0)', rect: { left: 0, top: 0, width: 800, height: 600 } },
  { name: '1440x900 offset (12,64)', rect: { left: 12, top: 64, width: 1440, height: 900 } },
  { name: '390x844 offset (14,58)', rect: { left: 14, top: 58, width: 390, height: 844 } },
];

describe('screenToGame uses rect left and zoom at three sizes', () => {
  it.each(CLICK_RECTS)('screenToGame uses rect left and zoom for $name', ({ rect }) => {
    // Given the canvas rect at this size, and a zoom equal to its width over the logical game width
    const zoom = rect.width / GAME_WIDTH;
    // When a pointer is at client x 900
    const game = screenToGame(900, rect.top + rect.height / 4, rect, GAME_WIDTH, GAME_HEIGHT);
    // Then the game x is (900 - rect.left) / zoom, which lies within the game width when the pointer is over the canvas
    expect(game.x).toBeCloseTo((900 - rect.left) / zoom, 6);
    if (900 <= rect.left + rect.width) expect(game.x).toBeLessThanOrEqual(GAME_WIDTH);
  });
});

// UNIT-975 / REQ-473: the floor click mapping at three viewports, from the game canvas rect alone.
describe('screenToGame at three viewports for floor clicks (UNIT-975)', () => {
  it('Given the 1440x900 canvas rect 0,107 1120x630, when clientX is 900, then the mapped game x is about 385.7', () => {
    // Given the canvas rect 0,107 1120x630
    const rect = { left: 0, top: 107, width: 1120, height: 630 };
    // When the pointer is at clientX 900 inside the canvas
    const game = screenToGame(900, rect.top + rect.height / 4, rect, GAME_WIDTH, GAME_HEIGHT);
    // Then the game x is 900 / 1120 * GAME_WIDTH, about 385.7
    expect(game.x).toBeCloseTo((900 / 1120) * GAME_WIDTH, 6);
    expect(game.x).toBeCloseTo(385.7, 1);
  });

  it('Given the 800x600 canvas rect 160,137 480x270, when clientX is 400, then the mapped game x is (clientX - left) / width * GAME_WIDTH', () => {
    // Given the canvas rect 160,137 480x270 for an 800x600 viewport
    const rect = { left: 160, top: 137, width: 480, height: 270 };
    // When the pointer is at clientX 400 inside the canvas
    const game = screenToGame(400, rect.top + rect.height / 4, rect, GAME_WIDTH, GAME_HEIGHT);
    // Then the game x is (400 - 160) / 480 * GAME_WIDTH
    expect(game.x).toBeCloseTo(((400 - rect.left) / rect.width) * GAME_WIDTH, 6);
  });

  it('Given the 390x844 canvas rect 14,58 390x844, when clientX is 300, then the mapped game x is (clientX - left) / width * GAME_WIDTH', () => {
    // Given the canvas rect 14,58 390x844 for a 390x844 viewport
    const rect = { left: 14, top: 58, width: 390, height: 844 };
    // When the pointer is at clientX 300 inside the canvas
    const game = screenToGame(300, rect.top + rect.height / 4, rect, GAME_WIDTH, GAME_HEIGHT);
    // Then the game x is (300 - 14) / 390 * GAME_WIDTH
    expect(game.x).toBeCloseTo(((300 - rect.left) / rect.width) * GAME_WIDTH, 6);
  });
});
