import { describe, expect, it } from 'vitest';
import { henHitArea, isHenTap } from './henHitAreas';
import { GARDEN_EFFECTS } from '../scenes/gardenAnimations';

/**
 * henHitArea(anchor, size) is the rectangle of garden pixels a tap may hit to mean "this hen".
 * isHenTap(point, anchor, size) says whether a garden point is inside it.
 * The anchor is the hen's drawn position: the bottom-centre of its sprite frame, where the hen
 * stands on the grass. The hen is drawn in the garden-hens sprite sheet cell (same size as its frame).
 */
const GARDEN_W = 320;
const GARDEN_H = 180;

const hen = () => {
  const e = GARDEN_EFFECTS.find((x) => x.key === 'garden-hens')!;
  return { anchor: { x: e.x, y: e.y }, size: { width: e.data.frameWidth, height: e.data.frameHeight } };
};

/** Points read off the drawn hen: centre, feet, and the middle of each edge of the frame. */
const drawnHenPoints = (anchor: { x: number; y: number }, size: { width: number; height: number }): Array<[string, { x: number; y: number }]> => {
  const left = anchor.x - size.width / 2;
  const right = anchor.x + size.width / 2;
  const top = anchor.y - size.height;
  const bottom = anchor.y;
  const midX = anchor.x;
  const midY = anchor.y - size.height / 2;
  return [
    ['centre', { x: midX, y: midY }],
    ['feet', { x: midX, y: bottom - 1 }],
    ['top edge', { x: midX, y: top + 1 }],
    ['bottom edge', { x: midX, y: bottom - 1 }],
    ['left edge', { x: left + 1, y: midY }],
    ['right edge', { x: right - 1, y: midY }],
    ['head', { x: midX, y: top + 4 }],
  ];
};

describe('henHitArea', () => {
  it('returns a rectangle with positive size', () => {
    const { anchor, size } = hen();
    const area = henHitArea(anchor, size);
    expect(area.width).toBeGreaterThan(0);
    expect(area.height).toBeGreaterThan(0);
  });

  it('covers the whole drawn hen, from its head down to its feet', () => {
    const { anchor, size } = hen();
    const area = henHitArea(anchor, size);
    expect(area.x).toBeLessThanOrEqual(anchor.x - size.width / 2);
    expect(area.y).toBeLessThanOrEqual(anchor.y - size.height);
    expect(area.x + area.width).toBeGreaterThanOrEqual(anchor.x + size.width / 2);
    expect(area.y + area.height).toBeGreaterThanOrEqual(anchor.y);
  });

  it('is no bigger than the drawn hen plus a small margin', () => {
    const { anchor, size } = hen();
    const margin = 4;
    const area = henHitArea(anchor, size);
    expect(area.x).toBeGreaterThanOrEqual(anchor.x - size.width / 2 - margin);
    expect(area.y).toBeGreaterThanOrEqual(anchor.y - size.height - margin);
    expect(area.x + area.width).toBeLessThanOrEqual(anchor.x + size.width / 2 + margin);
    expect(area.y + area.height).toBeLessThanOrEqual(anchor.y + margin);
  });

  it('stays inside the garden', () => {
    const { anchor, size } = hen();
    const area = henHitArea(anchor, size);
    expect(area.x).toBeGreaterThanOrEqual(0);
    expect(area.y).toBeGreaterThanOrEqual(0);
    expect(area.x + area.width).toBeLessThanOrEqual(GARDEN_W);
    expect(area.y + area.height).toBeLessThanOrEqual(GARDEN_H);
  });

  it('follows the hen when it is drawn somewhere else', () => {
    const { anchor, size } = hen();
    const moved = { x: anchor.x + 40, y: anchor.y - 6 };
    const area = henHitArea(moved, size);
    expect(area.x).toBeLessThanOrEqual(moved.x - size.width / 2);
    expect(area.y).toBeLessThanOrEqual(moved.y - size.height);
    expect(area.x + area.width).toBeGreaterThanOrEqual(moved.x + size.width / 2);
    expect(area.y + area.height).toBeGreaterThanOrEqual(moved.y);
  });
});

describe('isHenTap', () => {
  it.each(drawnHenPoints(hen().anchor, hen().size))('counts a tap on the drawn hen (%s) as a hen tap', (_name, p) => {
    const { anchor, size } = hen();
    expect(isHenTap(p, anchor, size)).toBe(true);
  });

  it('counts a tap on the hen when the hen is drawn somewhere else', () => {
    const { anchor, size } = hen();
    const moved = { x: anchor.x + 40, y: anchor.y - 6 };
    expect(isHenTap({ x: moved.x, y: moved.y - size.height / 2 }, moved, size)).toBe(true);
    expect(isHenTap({ x: anchor.x, y: anchor.y - size.height / 2 }, moved, size)).toBe(false);
  });

  it.each([
    ['beside the hen on the left', (a: { x: number; y: number }, s: { width: number; height: number }) => ({ x: a.x - s.width / 2 - 10, y: a.y - 10 })],
    ['beside the hen on the right', (a: { x: number; y: number }, s: { width: number; height: number }) => ({ x: a.x + s.width / 2 + 10, y: a.y - 10 })],
    ['above the hen', (a: { x: number; y: number }, s: { width: number; height: number }) => ({ x: a.x, y: a.y - s.height - 10 })],
    ['below the hen feet', (a: { x: number; y: number }) => ({ x: a.x, y: a.y + 10 })],
  ])('does not count a tap %s as a hen tap', (_name, at) => {
    const { anchor, size } = hen();
    expect(isHenTap(at(anchor, size), anchor, size)).toBe(false);
  });

  it('does not count a tap on the pond, which lies off the hen', () => {
    const { anchor, size } = hen();
    expect(isHenTap({ x: 230, y: 125 }, anchor, size)).toBe(false);
  });
});
