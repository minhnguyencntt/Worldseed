export const WALK_SPEED_PX_PER_S = 60;

export function stepTowards(x: number, targetX: number, deltaS: number): number {
  const dist = targetX - x;
  const maxStep = WALK_SPEED_PX_PER_S * Math.max(0, deltaS);
  if (Math.abs(dist) <= maxStep) return targetX;
  return x + Math.sign(dist) * maxStep;
}
