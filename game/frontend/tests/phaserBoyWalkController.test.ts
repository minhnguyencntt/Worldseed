import { describe, it, expect } from 'vitest';
import { WALK_SPEED, ARRIVAL_PX, stepBoyWalkX } from '../src/phaser/boyWalk';
import { createBoyWalkController } from '../src/phaser/boyWalkController';

describe('stepTowards', () => {
  describe('moves 60 px per second of delta', () => {
    it('moves the boy 30 px in 0.5 s toward a target to the right and 30 px toward a target to the left', () => {
      expect(WALK_SPEED).toBe(60);
      expect(stepBoyWalkX(100, 200, 0.5)).toBe(130);
      expect(stepBoyWalkX(100, 0, 0.5)).toBe(70);
    });
  });

  describe('never overshoots', () => {
    it('stops exactly at the target when one step would pass it, for targets ahead and behind, and at the current position', () => {
      expect(stepBoyWalkX(100, 110, 1)).toBe(110);
      expect(stepBoyWalkX(100, 90, 1)).toBe(90);
      expect(stepBoyWalkX(100, 100, 1)).toBe(100);
    });
  });

  describe('zero delta', () => {
    it('leaves x unchanged when no time has passed', () => {
      expect(stepBoyWalkX(100, 200, 0)).toBe(100);
    });
  });
});

describe('stepTowards speed tests', () => {
  it('moves 30 px toward a target 100 px to the right when 0.5 s has passed', () => {
    expect(stepBoyWalkX(0, 100, 0.5)).toBe(30);
  });

  it('stops exactly at a target 10 px away instead of overshooting it after 1 s', () => {
    expect(stepBoyWalkX(0, 10, 1)).toBe(10);
  });

  it('moves 6 px toward a target to the left when 0.1 s has passed, landing at x 44', () => {
    expect(stepBoyWalkX(50, 0, 0.1)).toBe(44);
  });

  it('exposes a walk speed of 60 px per second', () => {
    expect(WALK_SPEED).toBe(60);
    expect(stepBoyWalkX(0, 1000, 1)).toBe(WALK_SPEED);
  });
});

describe('createBoyWalkController', () => {
  describe('reports arrival once within 4 px', () => {
    it('reports the target as arrived when the boy is 4 px away, then reports nothing on the next update', () => {
      const c = createBoyWalkController();
      c.setTarget('bed', 100);
      expect(c.update(96, 0).arrivedId).toBe('bed');
      expect(c.update(96, 0).arrivedId).toBeNull();
    });

    it('does not report arrival when the boy is 5 px away', () => {
      const c = createBoyWalkController();
      c.setTarget('bed', 100);
      expect(c.update(95, 0).arrivedId).toBeNull();
    });
  });

  describe('walks in 6 px steps and reports arrival on update 16', () => {
    it('walks 6 px per 100 ms update, reports arrival once on update 16 at x 96, and never passes x 100', () => {
      const c = createBoyWalkController();
      c.setTarget('bed', 100);
      let x = 0;
      const arrivals: number[] = [];
      let maxX = -Infinity;
      for (let i = 1; i <= 16; i++) {
        const r = c.update(x, 100);
        x = r.x;
        maxX = Math.max(maxX, x);
        if (r.arrivedId) arrivals.push(i);
      }
      expect(arrivals).toEqual([16]);
      expect(x).toBe(96);
      expect(maxX).toBeLessThanOrEqual(100);
    });
  });

  describe('replaced target never reports', () => {
    it('drops the first target when a new one is set, so only the new target is ever reported', () => {
      const c = createBoyWalkController();
      c.setTarget('A', 300);
      expect(c.update(0, 1000)).toEqual({ x: 60, arrivedId: null });
      c.setTarget('B', 50);
      expect(c.update(60, 100)).toEqual({ x: 54, arrivedId: 'B' });
      expect(c.update(54, 100).arrivedId).toBeNull();
    });
  });
});
