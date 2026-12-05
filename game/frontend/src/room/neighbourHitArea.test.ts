import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { doorHitArea, type Rect } from './doorHitArea';
import { henHitArea } from './henHitAreas';
import { neighbourHitArea, isNeighbourTap } from './neighbourHitArea';
import { gardenRoom } from './rooms/gardenRoom';
import { GARDEN_EFFECTS, GARDEN_HENS_KEY, GARDEN_NEIGHBOUR_KEY } from '../scenes/gardenAnimations';
import {
  GATE_AREA,
  PATCH_MARKER_AREA,
  SOIL_PATCH_AREA,
  SPROUT_ANCHOR,
  getGardenZoom,
} from '../scenes/GardenScene';

// Contract these tests rely on:
//  - neighbourHitArea(anchor, size): the rectangle of garden pixels a tap may hit to mean "the neighbour".
//  - isNeighbourTap(point, anchor, size): whether a garden point is inside that rectangle (edges included).
//  - The anchor is the neighbour's drawn position: the bottom-centre of its sprite frame, as for the hens.
//  - GARDEN_EFFECTS has an entry with key GARDEN_NEIGHBOUR_KEY ('garden-neighbour') whose x, y is the anchor
//    and whose data is the frame size and count of public/art/garden/neighbour-idle.json.
//  - GardenScene exports GATE_AREA (the garden gate's tap zone), PATCH_MARKER_AREA, SOIL_PATCH_AREA,
//    SPROUT_ANCHOR (where the sprout and the grown plant stand, bottom-centre) and getGardenZoom.

// Phaser is only needed to load GardenScene's exports; nothing here draws.
vi.mock('phaser', () => {
  class Scene {
    sys: { settings: { key: string } };
    constructor(config?: string | { key: string }) {
      const key = typeof config === 'string' ? config : (config?.key ?? '');
      this.sys = { settings: { key } };
    }
  }
  const Phaser = {
    Scene,
    Scenes: { Events: { SHUTDOWN: 'shutdown', DESTROY: 'destroy' } },
    Scale: { Events: { RESIZE: 'resize' } },
    Math: { Clamp: (v: number, a: number, b: number) => Math.min(Math.max(v, a), b) },
  };
  return { default: Phaser, ...Phaser };
});

type Size = { width: number; height: number };
type Point = { x: number; y: number };

const GARDEN_W = 320;
const GARDEN_H = 180;

/** The neighbour as the garden draws it: its anchor and frame size from the garden effects table. */
const neighbour = () => {
  const e = GARDEN_EFFECTS.find((x) => x.key === GARDEN_NEIGHBOUR_KEY)!;
  return { anchor: { x: e.x, y: e.y }, size: { width: e.data.frameWidth, height: e.data.frameHeight } };
};

/** The drawn frame of a bottom-centre anchored sprite. */
const frameBox = (anchor: Point, size: Size): Rect => ({
  x: anchor.x - size.width / 2,
  y: anchor.y - size.height,
  width: size.width,
  height: size.height,
});

/** True when two rectangles share some area. Rectangles that only touch at an edge do not overlap. */
const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const centreOf = (r: Rect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

const readSize = (path: string): Size => {
  const data = JSON.parse(readFileSync(resolve(__dirname, path), 'utf8')) as { frameWidth: number; frameHeight: number };
  return { width: data.frameWidth, height: data.frameHeight };
};

/** Points read off the drawn neighbour: centre, feet, head, and the middle of each edge of the frame. */
const drawnNeighbourPoints = (anchor: Point, size: Size): Array<[string, Point]> => {
  const left = anchor.x - size.width / 2;
  const right = anchor.x + size.width / 2;
  const top = anchor.y - size.height;
  const midY = anchor.y - size.height / 2;
  return [
    ['centre', { x: anchor.x, y: midY }],
    ['feet', { x: anchor.x, y: anchor.y - 1 }],
    ['head', { x: anchor.x, y: top + 4 }],
    ['top edge', { x: anchor.x, y: top + 1 }],
    ['left edge', { x: left + 1, y: midY }],
    ['right edge', { x: right - 1, y: midY }],
  ];
};

describe('neighbourHitArea', () => {
  it('returns a rectangle with positive size', () => {
    const { anchor, size } = neighbour();
    const area = neighbourHitArea(anchor, size);
    expect(area.width).toBeGreaterThan(0);
    expect(area.height).toBeGreaterThan(0);
  });

  it('covers the whole drawn neighbour, from the head down to the feet', () => {
    const { anchor, size } = neighbour();
    const area = neighbourHitArea(anchor, size);
    expect(area.x).toBeLessThanOrEqual(anchor.x - size.width / 2);
    expect(area.y).toBeLessThanOrEqual(anchor.y - size.height);
    expect(area.x + area.width).toBeGreaterThanOrEqual(anchor.x + size.width / 2);
    expect(area.y + area.height).toBeGreaterThanOrEqual(anchor.y);
  });

  it('is no bigger than the drawn neighbour plus a small margin', () => {
    const { anchor, size } = neighbour();
    const margin = 12;
    const area = neighbourHitArea(anchor, size);
    expect(area.x).toBeGreaterThanOrEqual(anchor.x - size.width / 2 - margin);
    expect(area.y).toBeGreaterThanOrEqual(anchor.y - size.height - margin);
    expect(area.x + area.width).toBeLessThanOrEqual(anchor.x + size.width / 2 + margin);
    expect(area.y + area.height).toBeLessThanOrEqual(anchor.y + margin);
  });

  it('stays inside the garden', () => {
    const { anchor, size } = neighbour();
    const area = neighbourHitArea(anchor, size);
    expect(area.x).toBeGreaterThanOrEqual(0);
    expect(area.y).toBeGreaterThanOrEqual(0);
    expect(area.x + area.width).toBeLessThanOrEqual(GARDEN_W);
    expect(area.y + area.height).toBeLessThanOrEqual(GARDEN_H);
  });

  it('follows the neighbour when it is drawn somewhere else', () => {
    const { anchor, size } = neighbour();
    const moved = { x: anchor.x + 30, y: anchor.y - 8 };
    const area = neighbourHitArea(moved, size);
    expect(area.x).toBeLessThanOrEqual(moved.x - size.width / 2);
    expect(area.y).toBeLessThanOrEqual(moved.y - size.height);
    expect(area.x + area.width).toBeGreaterThanOrEqual(moved.x + size.width / 2);
    expect(area.y + area.height).toBeGreaterThanOrEqual(moved.y);
  });

  it('is at least 44 CSS px across at 375x667, where the garden canvas is at least 315x245 CSS px', () => {
    // The 320x568 phone's canvas is 260x146 CSS px; a 375x667 phone is at least 55 px wider and 99 px taller.
    const zoom = getGardenZoom(315, 245);
    const { anchor, size } = neighbour();
    const area = neighbourHitArea(anchor, size);
    expect(area.width * zoom).toBeGreaterThanOrEqual(44);
    expect(area.height * zoom).toBeGreaterThanOrEqual(44);
  });
});

describe('isNeighbourTap', () => {
  it.each(drawnNeighbourPoints(neighbour().anchor, neighbour().size))(
    'counts a tap on the drawn neighbour (%s) as a neighbour tap',
    (_name, p) => {
      const { anchor, size } = neighbour();
      expect(isNeighbourTap(p, anchor, size)).toBe(true);
    },
  );

  it('counts a tap on the neighbour when the neighbour is drawn somewhere else', () => {
    const { anchor, size } = neighbour();
    const moved = { x: anchor.x + 30, y: anchor.y - 8 };
    expect(isNeighbourTap({ x: moved.x, y: moved.y - size.height / 2 }, moved, size)).toBe(true);
    expect(isNeighbourTap({ x: anchor.x, y: anchor.y - size.height / 2 }, moved, size)).toBe(false);
  });

  it.each([
    ['beside the neighbour on the left', (a: Point, s: Size) => ({ x: a.x - s.width / 2 - 20, y: a.y - 20 })],
    ['beside the neighbour on the right', (a: Point, s: Size) => ({ x: a.x + s.width / 2 + 20, y: a.y - 20 })],
    ['above the neighbour', (a: Point, s: Size) => ({ x: a.x, y: a.y - s.height - 20 })],
    ['below the neighbour feet', (a: Point) => ({ x: a.x, y: a.y + 20 })],
  ])('does not count a tap %s as a neighbour tap', (_name, at) => {
    const { anchor, size } = neighbour();
    expect(isNeighbourTap(at(anchor, size), anchor, size)).toBe(false);
  });
});

describe('the neighbour tap area and the other garden objects', () => {
  const door = gardenRoom.objects.find((o) => o.id === 'cottage-door')!.position;
  const hen = GARDEN_EFFECTS.find((e) => e.key === GARDEN_HENS_KEY)!;
  const henAnchor = { x: hen.x, y: hen.y };
  const henSize = { width: hen.data.frameWidth, height: hen.data.frameHeight };
  const sproutSize = readSize('../art/garden-sprout.json');
  const grownSize = readSize('../../public/art/garden/grown-plant.json');

  /** Each other object's drawn sprites and tap areas, as rectangles of garden pixels. */
  const others: Array<[string, Rect[]]> = [
    ['cottage door', [doorHitArea(door)]],
    ['garden gate', [GATE_AREA]],
    ['hens', [henHitArea(henAnchor, henSize), frameBox(henAnchor, henSize)]],
    ['soil patch', [SOIL_PATCH_AREA]],
    ['patch arrow', [PATCH_MARKER_AREA]],
    ['sprout', [frameBox(SPROUT_ANCHOR, sproutSize)]],
    ['grown plant', [frameBox(SPROUT_ANCHOR, grownSize)]],
  ];

  it.each(others.flatMap(([name, rects]) => rects.map((r, i) => [`${name} (${i + 1})`, r] as const)))(
    'keeps the drawn neighbour and its tap area clear of the %s',
    (_name, rect) => {
      const { anchor, size } = neighbour();
      expect(overlaps(frameBox(anchor, size), rect), 'neighbour sprite').toBe(false);
      expect(overlaps(neighbourHitArea(anchor, size), rect), 'neighbour tap area').toBe(false);
    },
  );

  it.each([
    ['cottage door', door],
    ['garden gate', centreOf(GATE_AREA)],
    ['hens', { x: henAnchor.x, y: henAnchor.y - henSize.height / 2 }],
    ['soil patch', centreOf(SOIL_PATCH_AREA)],
    ['patch arrow', centreOf(PATCH_MARKER_AREA)],
    ['sprout', { x: SPROUT_ANCHOR.x, y: SPROUT_ANCHOR.y - sproutSize.height / 2 }],
  ])('does not count a tap on the %s as a neighbour tap', (_name, p) => {
    const { anchor, size } = neighbour();
    expect(isNeighbourTap(p, anchor, size)).toBe(false);
  });
});
