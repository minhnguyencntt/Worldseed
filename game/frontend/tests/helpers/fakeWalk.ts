import type { SceneObject } from '@game/entities/SceneObject';
import { advanceBoyWalk, cancelBoyWalk, createBoyWalkSession, startBoyWalk, type BoyWalkDeps, type BoyWalkScene } from '../../src/phaser/boyWalk';

// Test-only fake boy walk. It drives the single product mover in boyWalk.ts (startBoyWalk and advanceBoyWalk)
// with a fake boy whose x the mover writes. Nothing here defines walk logic; it only feeds the real functions.
export interface FakeWalk {
  setTarget(targetX: number): void;
  update(dtMs: number): number;
  cancel(): void;
}

// Creates a fake walk that starts at startX and calls onArrive through startBoyWalk when the boy arrives.
export function createFakeWalk(startX: number, onArrive: () => void): FakeWalk {
  const boy: BoyWalkDeps = { x: startX, facing: 'right', walkTo: () => {} };
  const scene = { boy, session: createBoyWalkSession() } as unknown as BoyWalkScene;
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
  };
}
