import { describe, it, expect, vi } from 'vitest';
import { createBoyWalkController } from '../src/phaser/boyWalkController';
import { ARRIVAL_PX } from '../src/phaser/boyWalk';

// The controller reports arrival through the `arrivedId` field of update()'s result
// and takes deltaMs. This helper forwards a reported arrival to the onArrive mock so
// the spec's "onArrive is called once with the target id" can be asserted directly.
function makeDriver() {
  const onArrive = vi.fn<(id: string) => void>();
  const controller = createBoyWalkController();
  const step = (x: number, deltaMs: number): number => {
    const r = controller.update(x, deltaMs);
    if (r.arrivedId !== null) onArrive(r.arrivedId);
    return r.x;
  };
  return { controller, onArrive, step };
}

describe('boy walk arrival', () => {
  describe('arrival is reported once', () => {
    it('Given a target 3 px away, When updated twice, Then onArrive is called once with the target id and not again', () => {
      const { controller, onArrive, step } = makeDriver();
      controller.setTarget('chair', 3);
      let x = step(0, 100);
      expect(onArrive).toHaveBeenCalledTimes(1);
      expect(onArrive).toHaveBeenCalledWith('chair');
      x = step(x, 100);
      expect(onArrive).toHaveBeenCalledTimes(1);
      expect(onArrive).not.toHaveBeenCalledWith('a');
    });
  });

  describe('no arrival while far away', () => {
    it('Given a target 10 px away, When updated for 50 ms, Then onArrive is not called', () => {
      const { controller, onArrive, step } = makeDriver();
      controller.setTarget('bed', 10);
      step(0, 50);
      expect(onArrive).not.toHaveBeenCalled();
    });
  });

  describe('replaced targets never report', () => {
    it('Given target a at 100 px walked 30 px, When target b at 32 is set and updated, Then onArrive is only called with b', () => {
      const { controller, onArrive, step } = makeDriver();
      controller.setTarget('a', 100);
      let x = step(0, 500);
      expect(x).toBe(30);
      controller.setTarget('b', 32);
      x = step(x, 100);
      expect(x).toBe(32);
      expect(onArrive).toHaveBeenCalledTimes(1);
      expect(onArrive.mock.calls.every(([id]) => id === 'b')).toBe(true);
      expect(onArrive).not.toHaveBeenCalledWith('a');
    });
  });

  describe('arrival tolerance', () => {
    it('Given ARRIVAL_PX, Then the arrival tolerance is 4 px', () => {
      expect(ARRIVAL_PX).toBe(4);
    });
  });
});
