import { describe, expect, it } from 'vitest';
import { tapToWorld } from './tapToWorld';

/**
 * tapToWorld(pointer, rect, room): pointer holds clientX/clientY (mouse and touch alike),
 * rect is the canvas's displayed rectangle (getBoundingClientRect) and room is the room's pixel size.
 * The room is fitted (contained, centred) inside the rect, so a rect with another aspect ratio has letterbox bars.
 */
const room = { width: 320, height: 180 };

interface Layout {
  name: string;
  rect: { left: number; top: number; width: number; height: number };
  scale: number; // client px per room px
  offX: number; // letterbox bar on the left, client px
  offY: number; // letterbox bar on the top, client px
}

const layouts: Layout[] = [
  { name: '1024x768', rect: { left: 0, top: 0, width: 1024, height: 768 }, scale: 3.2, offX: 0, offY: 96 },
  { name: '1280x800', rect: { left: 0, top: 0, width: 1280, height: 800 }, scale: 4, offX: 0, offY: 40 },
  { name: '390x844', rect: { left: 0, top: 0, width: 390, height: 844 }, scale: 390 / 320, offX: 0, offY: (844 - 180 * (390 / 320)) / 2 },
  // canvas not at the page origin
  { name: '390x844 offset', rect: { left: 12, top: 30, width: 390, height: 844 }, scale: 390 / 320, offX: 0, offY: (844 - 180 * (390 / 320)) / 2 },
];

// Where a room point sits on the page.
const toClient = (l: Layout, p: { x: number; y: number }) => ({
  clientX: l.rect.left + l.offX + p.x * l.scale,
  clientY: l.rect.top + l.offY + p.y * l.scale,
});
const mouse = (c: { clientX: number; clientY: number }) => ({ ...c, event: { type: 'mousedown' } });
const touch = (c: { clientX: number; clientY: number }) => ({
  clientX: c.clientX,
  clientY: c.clientY,
  event: { type: 'touchstart', touches: [{ clientX: c.clientX, clientY: c.clientY }] },
});

const near = (got: { x: number; y: number } | null, want: { x: number; y: number }) => {
  expect(got).not.toBeNull();
  expect(Math.abs(got!.x - want.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(got!.y - want.y)).toBeLessThanOrEqual(1);
};

describe.each(layouts)('tapToWorld at $name', (l) => {
  const points = {
    'top-left': { x: 1, y: 1 },
    'top-right': { x: 319, y: 1 },
    'bottom-left': { x: 1, y: 179 },
    'bottom-right': { x: 319, y: 179 },
    center: { x: 160, y: 90 },
    interior: { x: 77, y: 131 },
  };

  for (const [label, p] of Object.entries(points)) {
    it(`maps a mouse pointer at the ${label} to the room point under it`, () => {
      near(tapToWorld(mouse(toClient(l, p)), l.rect, room), p);
    });
    it(`maps a touch pointer at the ${label} to the room point under it`, () => {
      near(tapToWorld(touch(toClient(l, p)), l.rect, room), p);
    });
  }

  it('gives the same point for mouse and touch', () => {
    const c = toClient(l, points.interior);
    expect(tapToWorld(touch(c), l.rect, room)).toEqual(tapToWorld(mouse(c), l.rect, room));
  });

  it('gives no point outside the canvas rectangle', () => {
    const { left, top, width, height } = l.rect;
    const midX = left + width / 2;
    const midY = top + height / 2;
    for (const c of [
      { clientX: left - 5, clientY: midY },
      { clientX: left + width + 5, clientY: midY },
      { clientX: midX, clientY: top - 5 },
      { clientX: midX, clientY: top + height + 5 },
    ]) {
      expect(tapToWorld(mouse(c), l.rect, room)).toBeNull();
      expect(tapToWorld(touch(c), l.rect, room)).toBeNull();
    }
  });

  it('gives no point just outside the room edges', () => {
    const w = room.width * l.scale;
    const h = room.height * l.scale;
    const x0 = l.rect.left + l.offX;
    const y0 = l.rect.top + l.offY;
    const midX = x0 + w / 2;
    const midY = y0 + h / 2;
    for (const c of [
      { clientX: x0 - 3, clientY: midY },
      { clientX: x0 + w + 3, clientY: midY },
      { clientX: midX, clientY: y0 - 3 },
      { clientX: midX, clientY: y0 + h + 3 },
    ]) {
      expect(tapToWorld(mouse(c), l.rect, room)).toBeNull();
      expect(tapToWorld(touch(c), l.rect, room)).toBeNull();
    }
  });

  it('follows a changed canvas rectangle on the next call (no cached size)', () => {
    const c = toClient(l, points.interior);
    const first = tapToWorld(mouse(c), l.rect, room);
    const wider = { ...l.rect, width: l.rect.width * 2, height: l.rect.height * 2 };
    const second = tapToWorld(mouse(c), wider, room);
    near(first, points.interior);
    expect(second).not.toEqual(first);
  });
});

describe('tapToWorld bad input', () => {
  const rect = { left: 0, top: 0, width: 1024, height: 768 };
  it('ignores non-finite coordinates', () => {
    expect(tapToWorld({ clientX: NaN, clientY: 300 }, rect, room)).toBeNull();
    expect(tapToWorld({ clientX: 300, clientY: Infinity }, rect, room)).toBeNull();
  });
  it('gives no point for an empty canvas rectangle', () => {
    expect(tapToWorld({ clientX: 0, clientY: 0 }, { left: 0, top: 0, width: 0, height: 0 }, room)).toBeNull();
  });
});
