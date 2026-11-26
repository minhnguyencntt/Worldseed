export const WALK_SPEED_PX_PER_S = 60;

export const ARRIVE_DISTANCE_PX = 4;

export function stepTowards(x: number, targetX: number, deltaS: number): number {
  const dist = targetX - x;
  const maxStep = WALK_SPEED_PX_PER_S * Math.max(0, deltaS);
  if (Math.abs(dist) <= maxStep) return targetX;
  return x + Math.sign(dist) * maxStep;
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
      if (Math.abs(targetX - x) > ARRIVE_DISTANCE_PX) return { x, arrivedId: null };
      const arrived = targetId;
      targetId = null;
      return { x, arrivedId: arrived };
    },
  };
}
