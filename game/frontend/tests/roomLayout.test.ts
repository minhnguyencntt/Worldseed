import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadWorld } from '../../src/content/loader';
import {
  BOY_H,
  FLOOR_BOTTOM_Y,
  FLOOR_TOP_Y,
  OBJECT_SCALE,
  ROOM_OBJECT_SIZES,
  ROOM_W,
  baseY,
  spriteBounds,
} from '../src/layout/roomLayout';

const world = loadWorld(join(process.cwd(), '..', 'src', 'content', 'worlds', 'the-boys-room'));
const scene = world.scenes.find((s) => s.id === 'bedroom')!;
const sizes = ROOM_OBJECT_SIZES as Record<string, { width: number; height: number }>;
const ORIGIN = { x: 0, y: 0 };

function sizeOf(o: { id: string; asset?: string }) {
  const base = o.asset?.split('/').pop();
  return sizes[o.id] ?? (o.asset ? sizes[o.asset] : undefined) ?? (base ? sizes[base] : undefined);
}
function find(...names: string[]) {
  const o = scene.objects.find((x) => names.includes(x.id) || names.includes(x.asset?.split('/').pop() ?? ''));
  if (!o) throw new Error(`object not found: ${names.join('/')}`);
  return o;
}
function bounds(...names: string[]) {
  const o = find(...names);
  const s = sizeOf(o);
  if (!s) throw new Error(`no ROOM_OBJECT_SIZES entry for ${o.id}`);
  return spriteBounds(o.position!, ORIGIN, o.scale ?? 1, s);
}

describe('room layout rules', () => {
  it('floor objects stand in the floor band and wall objects end above it', () => {
    for (const n of ['bed', 'desk', 'bookshelf', 'plant', 'door']) {
      const b = baseY(bounds(n));
      expect(b, n).toBeGreaterThanOrEqual(FLOOR_TOP_Y);
      expect(b, n).toBeLessThanOrEqual(FLOOR_BOTTOM_Y);
    }
    for (const n of ['window', 'poster']) {
      expect(baseY(bounds(n)), n).toBeLessThan(FLOOR_TOP_Y);
    }
  });

  it('computer and lamp rest on the desk top', () => {
    const deskY = bounds('desk').y;
    expect(baseY(bounds('computer', 'old-computer'))).toBe(deskY);
    expect(baseY(bounds('lamp'))).toBe(deskY);
  });

  it('one scale, bed and door ratios, rug centre, door at the wall', () => {
    for (const o of scene.objects.filter((x) => sizeOf(x))) {
      expect(o.scale, o.id).toBe(OBJECT_SCALE);
    }
    const bed = bounds('bed');
    expect(bed.width).toBeGreaterThanOrEqual(1.5 * BOY_H);
    expect(bed.width).toBeLessThanOrEqual(2.2 * BOY_H);
    const door = bounds('door');
    expect(door.height).toBeGreaterThanOrEqual(1.2 * BOY_H);
    expect(door.height).toBeLessThanOrEqual(1.6 * BOY_H);
    const rug = bounds('rug');
    expect(Math.abs(rug.x + rug.width / 2 - ROOM_W / 2)).toBeLessThanOrEqual(40);
    for (const b of [door, bounds('secret-door-open', 'secret-door')]) {
      expect(Math.min(b.x, ROOM_W - (b.x + b.width))).toBeLessThanOrEqual(24);
    }
  });

  it('interactionBounds equals sprite bounds within 1 px for every object', () => {
    const objs = scene.objects.filter((x) => sizeOf(x));
    expect(objs.length).toBeGreaterThanOrEqual(11);
    for (const o of objs) {
      const exp = spriteBounds(o.position!, ORIGIN, o.scale ?? 1, sizeOf(o));
      const got = o.interactionBounds!;
      expect(Math.abs(got.x - exp.x), `${o.id} x`).toBeLessThanOrEqual(1);
      expect(Math.abs(got.y - exp.y), `${o.id} y`).toBeLessThanOrEqual(1);
      expect(Math.abs(got.width - exp.width), `${o.id} width`).toBeLessThanOrEqual(1);
      expect(Math.abs(got.height - exp.height), `${o.id} height`).toBeLessThanOrEqual(1);
    }
  });
});
