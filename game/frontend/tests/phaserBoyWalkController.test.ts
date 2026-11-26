import { describe, it, expect } from 'vitest';
import { WALK_SPEED_PX_PER_S, stepTowards } from '../src/phaser/boyWalkController';

describe('stepTowards', () => {
  describe('moves 60 px per second of delta', () => {
    it('moves the boy 30 px in 0.5 s toward a target to the right and 30 px toward a target to the left', () => {
      expect(WALK_SPEED_PX_PER_S).toBe(60);
      expect(stepTowards(100, 200, 0.5)).toBe(130);
      expect(stepTowards(100, 0, 0.5)).toBe(70);
    });
  });

  describe('never overshoots', () => {
    it('stops exactly at the target when one step would pass it, for targets ahead and behind, and at the current position', () => {
      expect(stepTowards(100, 110, 1)).toBe(110);
      expect(stepTowards(100, 90, 1)).toBe(90);
      expect(stepTowards(100, 100, 1)).toBe(100);
    });
  });

  describe('zero delta', () => {
    it('leaves x unchanged when no time has passed', () => {
      expect(stepTowards(100, 200, 0)).toBe(100);
    });
  });
});
