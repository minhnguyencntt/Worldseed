import { ARRIVAL_PX, WALK_SPEED, stepBoyWalkX } from './boyWalk';

export function stepTowards(x: number, targetX: number, deltaS: number): number {
  return stepBoyWalkX(x, targetX, Math.max(0, deltaS));
}

export interface BoyWalkController {
  setTarget(targetId: string, targetX: number): void;
  update(boyX: number, deltaMs: number): { x: number; arrivedId: string | null };
}

export function createBoyWalkController(): BoyWalkController {
  let targetId: string | null = null;
  let targetX = 0;
  return {
    setTarget(id, x) { targetId = id; targetX = x; },
    update(boyX, deltaMs) {
      if (targetId === null) return { x: boyX, arrivedId: null };
      const x = stepTowards(boyX, targetX, deltaMs / 1000);
      if (Math.abs(targetX - x) > ARRIVAL_PX) return { x, arrivedId: null };
      const arrived = targetId;
      targetId = null;
      return { x, arrivedId: arrived };
    },
  };
}
