import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  createEventBus,
  type ObjectBounds,
  type PhaserToReactEvents,
} from '../src/phaser/events';

describe('objectHover and objectClick payload types', () => {
  it('ObjectBounds has numeric x, y, width and height fields', () => {
    expectTypeOf<ObjectBounds>().toEqualTypeOf<{ x: number; y: number; width: number; height: number }>();
  });

  it('objectHover payload carries id: string | null and bounds: ObjectBounds | null', () => {
    expectTypeOf<PhaserToReactEvents['objectHover']>().toEqualTypeOf<{ id: string | null; bounds: ObjectBounds | null }>();
  });

  it('objectClick payload carries id: string and bounds: ObjectBounds', () => {
    expectTypeOf<PhaserToReactEvents['objectClick']>().toEqualTypeOf<{ id: string; bounds: ObjectBounds }>();
  });
});

describe('event bus delivers object bounds unchanged', () => {
  const rect: ObjectBounds = { x: 90, y: 35, width: 64, height: 48 };

  it('delivers the same bounds to an objectHover subscriber', () => {
    const bus = createEventBus<PhaserToReactEvents>();
    const hoverSeen: PhaserToReactEvents['objectHover'][] = [];
    bus.on('objectHover', (payload) => hoverSeen.push(payload));

    bus.emit('objectHover', { id: 'desk', bounds: rect });

    expect(hoverSeen).toEqual([{ id: 'desk', bounds: rect }]);
  });

  it('delivers the same bounds to an objectClick subscriber', () => {
    const bus = createEventBus<PhaserToReactEvents>();
    const clickSeen: PhaserToReactEvents['objectClick'][] = [];
    bus.on('objectClick', (payload) => clickSeen.push(payload));

    bus.emit('objectClick', { id: 'desk', bounds: rect });

    expect(clickSeen).toEqual([{ id: 'desk', bounds: rect }]);
  });
});
