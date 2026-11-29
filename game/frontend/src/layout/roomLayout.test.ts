// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { parse } from 'yaml';
import {
  FLOOR_TOP_Y,
  FLOOR_BOTTOM_Y,
  baseY,
  OBJECT_SCALE,
  BOY_H,
  ROOM_W,
  spriteBounds,
  ROOM_OBJECT_SIZES,
  type Box,
} from './roomLayout';
import { objectDepth, boyDepth, RUG_DEPTH } from './roomDepth';
import { applyObjectDepth, applyBoyDepth } from '../phaser/depthSort';

type Obj = {
  id: string;
  asset: string;
  position: { x: number; y: number };
  scale: number;
  interactionBounds?: Box;
};
const yamlPath = fileURLToPath(
  new URL('../../../src/content/worlds/the-boys-room/scenes/bedroom.yaml', import.meta.url),
);
const scene = parse(readFileSync(yamlPath, 'utf8')) as { objects: Obj[] };
const objects = scene.objects.filter((o) => o.id !== 'room-background');
const origin = { x: 0, y: 0 };
const boxOf = (o: Obj): Box => spriteBounds(o.position, origin, o.scale, ROOM_OBJECT_SIZES[o.asset]);
const byId = (id: string) => objects.find((o) => o.id === id) as Obj;

describe('objects stand on the floor or wall', () => {
  it('objects stand on the floor or wall: floor, wall and desk-top rules name the failing object id', () => {
    const floor = ['bed', 'desk', 'bookshelf', 'plant', 'door'];
    const wall = ['window', 'poster'];
    const deskTop = byId('desk').position.y;
    for (const id of floor) {
      const b = baseY(boxOf(byId(id)));
      expect(b >= FLOOR_TOP_Y && b <= FLOOR_BOTTOM_Y, `${id}: baseY ${b} outside floor band`).toBe(true);
    }
    for (const id of wall) {
      const b = boxOf(byId(id));
      expect(b.y + b.height <= FLOOR_TOP_Y, `${id}: bottom ${b.y + b.height} below FLOOR_TOP_Y`).toBe(true);
    }
    for (const id of ['computer', 'lamp']) {
      const b = baseY(boxOf(byId(id)));
      expect(b, `${id}: baseY must equal desk top y`).toBe(deskTop);
    }
  });
});

describe('one scale, bed and door sizes, rug and door position', () => {
  it('one scale: every object uses OBJECT_SCALE', () => {
    for (const o of objects) expect(o.scale, `${o.id}: scale`).toBe(OBJECT_SCALE);
  });
  it('one scale: bed width and door height are proportional to the boy', () => {
    const bed = boxOf(byId('bed')).width / BOY_H;
    const door = boxOf(byId('door')).height / BOY_H;
    expect(bed >= 1.5 && bed <= 2.2, `bed: width/BOY_H ${bed}`).toBe(true);
    expect(door >= 1.2 && door <= 1.6, `door: height/BOY_H ${door}`).toBe(true);
  });
  it('one scale: rug is on the floor, centred, at RUG_DEPTH; door is by a side wall', () => {
    const rug = boxOf(byId('rug'));
    expect(baseY(rug) >= FLOOR_TOP_Y && baseY(rug) <= FLOOR_BOTTOM_Y, `rug: baseY ${baseY(rug)}`).toBe(true);
    expect(Math.abs(rug.x + rug.width / 2 - ROOM_W / 2), 'rug: centre x offset').toBeLessThanOrEqual(40);
    const setDepth = vi.fn();
    applyObjectDepth({ setDepth }, 'rug', rug);
    expect(setDepth, 'rug: depth').toHaveBeenCalledWith(RUG_DEPTH);
    const door = byId('door');
    const w = ROOM_OBJECT_SIZES[door.asset].width * door.scale;
    const edge = Math.min(Math.abs(door.position.x), Math.abs(door.position.x + w - ROOM_W));
    expect(edge, 'door: distance to side wall edge').toBeLessThanOrEqual(24);
  });
});

describe('interactionBounds equal spriteBounds', () => {
  it('interactionBounds equal spriteBounds within 1 px for every object', () => {
    for (const o of objects) {
      const ib = o.interactionBounds;
      expect(ib, `${o.id}: interactionBounds missing`).toBeDefined();
      const sb = boxOf(o);
      for (const k of ['x', 'y', 'width', 'height'] as const) {
        expect(Math.abs((ib as Box)[k] - sb[k]), `${o.id}: interactionBounds.${k}`).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('boy depth is above the desk when below its base and lower above it', () => {
  const deskBox = boxOf(byId('desk'));
  const deskBase = baseY(deskBox);
  it('boy depth is above desk depth when boy y > desk baseY and below when less', () => {
    expect(boyDepth(deskBase + 10)).toBeGreaterThan(objectDepth(deskBox));
    expect(boyDepth(deskBase - 10)).toBeLessThan(objectDepth(deskBox));
  });
  it('boy depth: applyObjectDepth and applyBoyDepth call setDepth with these values', () => {
    const objSet = vi.fn();
    applyObjectDepth({ setDepth: objSet }, 'desk', deskBox);
    expect(objSet).toHaveBeenCalledWith(objectDepth(deskBox));
    const boySet = vi.fn();
    applyBoyDepth({ y: deskBase + 10, setDepth: boySet });
    expect(boySet).toHaveBeenCalledWith(boyDepth(deskBase + 10));
  });
});
