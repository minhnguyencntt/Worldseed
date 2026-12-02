import { describe, expect, it } from 'vitest';
import { doorHitArea, isDoorTap } from './doorHitArea';
import { gardenRoom } from './rooms/gardenRoom';
import { CELL_SIZE } from './walkController';

/**
 * doorHitArea(door) is the rectangle of room pixels a tap may hit to mean "the cottage door".
 * isDoorTap(point, door) says whether a room point is inside it.
 * The drawn door in garden-scene.webp (320x180 room) spans roughly x 150-172 and y 70-100:
 * the arched wooden door sits at the base of the cottage wall, which ends at y=100.
 */
const door = () => gardenRoom.objects.find((o) => o.id === 'cottage-door')!.position;

// Points read off the drawn door: centre, its corners (inset a little) and the middle of each edge.
const drawnDoorPoints: Array<[string, { x: number; y: number }]> = [
  ['centre', { x: 161, y: 85 }],
  ['top left', { x: 152, y: 72 }],
  ['top right', { x: 170, y: 72 }],
  ['bottom left', { x: 152, y: 98 }],
  ['bottom right', { x: 170, y: 98 }],
  ['top edge', { x: 161, y: 72 }],
  ['bottom edge', { x: 161, y: 98 }],
  ['left edge', { x: 152, y: 85 }],
  ['right edge', { x: 170, y: 85 }],
];

// Points just outside the drawn door: the cottage wall beside it, the roof above and the path below.
const outsideDoorPoints: Array<[string, { x: number; y: number }]> = [
  ['wall left of the door', { x: 140, y: 85 }],
  ['wall right of the door', { x: 185, y: 85 }],
  ['roof above the door', { x: 161, y: 55 }],
  ['path below the wall', { x: 161, y: 115 }],
  ['path beside the door step', { x: 185, y: 105 }],
];

describe('doorHitArea', () => {
  it('returns a rectangle with positive size', () => {
    const area = doorHitArea(door());
    expect(area.width).toBeGreaterThan(0);
    expect(area.height).toBeGreaterThan(0);
  });

  it('covers the whole drawn door, not just a point at its centre', () => {
    const area = doorHitArea(door());
    expect(area.x).toBeLessThanOrEqual(150);
    expect(area.y).toBeLessThanOrEqual(70);
    expect(area.x + area.width).toBeGreaterThanOrEqual(172);
    expect(area.y + area.height).toBeGreaterThanOrEqual(100);
  });

  it('is no bigger than the drawn door plus a small margin', () => {
    const area = doorHitArea(door());
    expect(area.x).toBeGreaterThanOrEqual(144);
    expect(area.y).toBeGreaterThanOrEqual(64);
    expect(area.x + area.width).toBeLessThanOrEqual(178);
    expect(area.y + area.height).toBeLessThanOrEqual(104);
  });

  it('covers the door cell the boy stands on when he walks onto the door', () => {
    const area = doorHitArea(door());
    const cellX = Math.floor(door().x / CELL_SIZE) * CELL_SIZE;
    const cellY = Math.floor(door().y / CELL_SIZE) * CELL_SIZE;
    expect(area.x).toBeLessThanOrEqual(cellX);
    expect(area.y).toBeLessThanOrEqual(cellY);
    expect(area.x + area.width).toBeGreaterThanOrEqual(cellX + CELL_SIZE);
    expect(area.y + area.height).toBeGreaterThanOrEqual(cellY + CELL_SIZE);
  });
});

describe('isDoorTap', () => {
  it.each(drawnDoorPoints)('counts a tap on the drawn door (%s) as a door tap', (_name, p) => {
    expect(isDoorTap(p, door())).toBe(true);
  });

  it('counts every point of the door cell as a door tap', () => {
    const cellX = Math.floor(door().x / CELL_SIZE) * CELL_SIZE;
    const cellY = Math.floor(door().y / CELL_SIZE) * CELL_SIZE;
    for (let dx = 0.5; dx < CELL_SIZE; dx += 2) {
      for (let dy = 0.5; dy < CELL_SIZE; dy += 2) {
        expect(isDoorTap({ x: cellX + dx, y: cellY + dy }, door()), `${cellX + dx},${cellY + dy}`).toBe(true);
      }
    }
  });

  it.each(outsideDoorPoints)('does not count a tap on the %s as a door tap', (_name, p) => {
    expect(isDoorTap(p, door())).toBe(false);
  });

  it('does not count a tap on the garden gate as a door tap', () => {
    const gate = gardenRoom.objects.find((o) => o.id === 'garden-gate')!.position;
    expect(isDoorTap(gate, door())).toBe(false);
  });

  it('follows the door when it is placed elsewhere', () => {
    const moved = { x: door().x + 40, y: door().y };
    expect(isDoorTap({ x: 161 + 40, y: 85 }, moved)).toBe(true);
    expect(isDoorTap({ x: 161, y: 85 }, moved)).toBe(false);
  });
});
