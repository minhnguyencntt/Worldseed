export const ARRIVE_DISTANCE_PX = 4

export type WalkFacing = 'left' | 'right'
export interface WalkChoice { animation: 'walk-left' | 'walk-right' | 'idle'; facing: WalkFacing }
export type WalkAnimation = WalkChoice['animation'];

export function chooseWalkAnimation(boyX: number, targetX: number, facing: WalkFacing): WalkChoice {
  const dx = targetX - boyX
  if (dx > ARRIVE_DISTANCE_PX) return { animation: 'walk-right', facing: 'right' }
  if (-dx > ARRIVE_DISTANCE_PX) return { animation: 'walk-left', facing: 'left' }
  return { animation: 'idle', facing }
}
