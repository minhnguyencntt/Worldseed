import { describe, it, expect, vi } from 'vitest';
import { objectDepth, boyDepth, RUG_DEPTH, OVERLAY_DEPTH_MIN } from '../src/layout/roomDepth';
import { FLOOR_TOP_Y, FLOOR_BOTTOM_Y } from '../src/layout/roomLayout';
import { applyBoyDepth, applyObjectDepth } from '../src/phaser/depthSort';

// Desk bounds: position {160,150}, size 80x44, origin 0,0 -> base y 194.
const deskBounds = { x: 160, y: 150, width: 80, height: 44 };

describe('room depth rules', () => {
  it('boy is above the desk when boy y > desk base y and below when smaller', () => {
    expect(objectDepth(deskBounds)).toBe(194);
    expect(boyDepth(240)).toBeGreaterThan(objectDepth(deskBounds));
    expect(boyDepth(150)).toBeLessThan(objectDepth(deskBounds));
    expect(boyDepth(123)).toBe(123);
  });

  it('rug depth is below the boy and applyBoyDepth sets feet y', () => {
    expect(RUG_DEPTH).toBeLessThan(boyDepth(FLOOR_TOP_Y));
    expect(OVERLAY_DEPTH_MIN).toBeGreaterThan(FLOOR_BOTTOM_Y);

    const boy = { y: 240, setDepth: vi.fn() };
    applyBoyDepth(boy as never);
    expect(boy.setDepth).toHaveBeenCalledWith(240);

    const sprite = { setDepth: vi.fn() };
    applyObjectDepth(sprite as never, 'objects/desk', deskBounds);
    expect(sprite.setDepth).toHaveBeenCalledWith(194);

    const rug = { setDepth: vi.fn() };
    applyObjectDepth(rug as never, 'objects/rug', { x: 0, y: 100, width: 100, height: 60 });
    expect(rug.setDepth).toHaveBeenCalledWith(RUG_DEPTH);
  });
});
