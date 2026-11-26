export const ARRIVE_DISTANCE_PX = 4

export const WALK_SPEED_PX_PER_S = 60;
export const ARRIVAL_PX = 4;

export function stepTowards(x: number, targetX: number, dtMs: number): number {
  const step = (WALK_SPEED_PX_PER_S * dtMs) / 1000;
  const delta = targetX - x;
  if (Math.abs(delta) <= step) return targetX;
  return x + Math.sign(delta) * step;
}

export type WalkFacing = 'left' | 'right'
export interface WalkChoice { animation: 'walk-left' | 'walk-right' | 'idle'; facing: WalkFacing }
export type WalkAnimation = WalkChoice['animation'];

export function chooseWalkAnimation(boyX: number, targetX: number, facing: WalkFacing): WalkChoice {
  const dx = targetX - boyX
  if (dx > ARRIVE_DISTANCE_PX) return { animation: 'walk-right', facing: 'right' }
  if (-dx > ARRIVE_DISTANCE_PX) return { animation: 'walk-left', facing: 'left' }
  return { animation: 'idle', facing }
}
