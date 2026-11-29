import { vi, type Mock } from 'vitest';
import type { SceneObject } from '@game/entities/SceneObject';
import { advanceBoyWalk, cancelBoyWalk, createBoyWalkSession, startBoyWalk, type BoyWalkDeps, type BoyWalkScene } from '../../src/phaser/boyWalk';
import { createStepper, type Stepper } from '../../src/phaser/stepSounds';

// Test-only fake boy walk. It drives the single product mover in boyWalk.ts (startBoyWalk and advanceBoyWalk)
// with a fake boy whose x the mover writes. Nothing here defines walk logic; it only feeds the real functions.
export interface FakeWalk {
  setTarget(targetX: number): void;
  update(dtMs: number): number;
  cancel(): void;
  stepper: SpyStepper;
}

// A stepper whose advance and reset are spies, matching the Stepper contract boyWalk.ts calls. Each call is forwarded to the real createStepper, so the step alternation is still real.
// tick is the spec name for advance (walking time), and stop is the spec name for reset (arrival and cancel); they are the same spies.
export interface SpyStepper extends Stepper {
  advance: Mock<(dtSeconds: number) => void>;
  reset: Mock<() => void>;
  tick: Mock<(dtSeconds: number) => void>;
  stop: Mock<() => void>;
}

export function createSpyStepper(): SpyStepper {
  const real = createStepper();
  const advance = vi.fn((dtSeconds: number) => real.advance(dtSeconds));
  const reset = vi.fn(() => real.reset());
  return { advance, reset, tick: advance, stop: reset };
}

// Creates a fake walk that starts at startX and calls onArrive through startBoyWalk when the boy arrives.
export function createFakeWalk(startX: number, onArrive: () => void): FakeWalk {
  const boy: BoyWalkDeps = { x: startX, facing: 'right', walkTo: () => {} };
  const stepper = createSpyStepper();
  const scene = { boy, session: createBoyWalkSession(), stepper } as unknown as BoyWalkScene;
  return {
    setTarget(targetX: number) {
      const target = { spec: { id: 'target', position: { x: targetX } } } as unknown as SceneObject;
      startBoyWalk(scene, target, onArrive);
    },
    update(dtMs: number): number {
      advanceBoyWalk(scene, dtMs / 1000);
      return boy.x;
    },
    cancel() {
      cancelBoyWalk(scene.session);
    },
    stepper,
  };
}
