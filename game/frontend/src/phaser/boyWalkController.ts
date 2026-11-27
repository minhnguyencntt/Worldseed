import { stepBoyWalkX, WALK_SPEED } from './boyWalk';

export const WALK_SPEED_PX_PER_S = WALK_SPEED;

export const ARRIVAL_PX = 4;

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
      // Arrival is exact: stepBoyWalkX lands on targetX itself, so the walk's own arrival and this one meet at the same x.
      if (x !== targetX) return { x, arrivedId: null };
      const arrived = targetId;
      targetId = null;
      return { x, arrivedId: arrived };
    },
  };
}
