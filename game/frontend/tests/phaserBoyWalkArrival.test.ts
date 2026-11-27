import { describe, it, expect, vi } from 'vitest';
import { createFakeWalk } from './helpers/fakeWalk';

vi.mock('../src/runtime/objectActions', () => ({ performObjectAction: vi.fn() }));
import { ARRIVAL_PX } from '../src/phaser/boyWalk';

// The controller in boyWalk.ts reports arrival through the onArrive callback given at construction.
// Each walk has one target, so the test names the target through a variable the callback reads.
describe('boy walk arrival', () => {
  describe('arrival is reported once', () => {
    it('Given a target 3 px away, When updated twice, Then onArrive is called once with the target id and not again', () => {
      const onArrive = vi.fn<(id: string) => void>();
      let currentId = 'chair';
      const controller = createFakeWalk(0, () => onArrive(currentId));
      controller.setTarget(3);
      controller.update(100);
      expect(onArrive).toHaveBeenCalledTimes(1);
      expect(onArrive).toHaveBeenCalledWith('chair');
      controller.update(100);
      expect(onArrive).toHaveBeenCalledTimes(1);
      expect(onArrive).not.toHaveBeenCalledWith('a');
    });
  });

  describe('no arrival while far away', () => {
    it('Given a target 10 px away, When updated for 50 ms, Then onArrive is not called', () => {
      const onArrive = vi.fn<(id: string) => void>();
      const controller = createFakeWalk(0, () => onArrive('bed'));
      controller.setTarget(10);
      controller.update(50);
      expect(onArrive).not.toHaveBeenCalled();
    });
  });

  describe('replaced targets never report', () => {
    it('Given target a at 100 px walked 30 px, When target b at 32 is set and updated, Then onArrive is only called with b', () => {
      const onArrive = vi.fn<(id: string) => void>();
      let currentId = 'a';
      const controller = createFakeWalk(0, () => onArrive(currentId));
      controller.setTarget(100);
      let x = controller.update(500);
      expect(x).toBe(30);
      currentId = 'b';
      controller.setTarget(32);
      x = controller.update(100);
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
